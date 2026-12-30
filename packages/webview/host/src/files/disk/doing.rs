//! What is done to files and folders, once `reach.rs` has said that it may be.
use std::fs::{self, Metadata};
use std::io::{self, ErrorKind, Read as _, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;

use super::reach::{Reach, is_still};
use crate::files::beside;
use crate::names::EntryName;

/// What a page can hold at once. More than that is read in parts.
const LARGEST: u64 = 1 << 31;
/// A list that is longer would only fill the memory: somebody has asked for the whole disk.
const LONGEST: usize = 1_000_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    File,
    Folder,
    /// A device, or a link that leads to nothing or to where the page may not go.
    Other,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct About {
    kind: Kind,
    size: u64,
    /// In milliseconds, as a page counts them.
    pub modified: u64,
    is_link: bool,
}
impl About {
    /// Of something that the page may read. A link has already been followed.
    pub fn of(about: &Metadata, is_link: bool) -> Self {
        let kind = if about.is_dir() {
            Kind::Folder
        } else if about.is_file() {
            Kind::File
        } else {
            Kind::Other
        };
        let written = about.modified().ok();
        let since = written.and_then(|time| time.duration_since(UNIX_EPOCH).ok());
        let millis = since.map_or(0, |time| time.as_millis());
        Self {
            kind,
            size: if kind == Kind::File { about.len() } else { 0 },
            modified: u64::try_from(millis).unwrap_or(u64::MAX),
            is_link,
        }
    }
}

/// The way from the folder that was asked for, and what is there. The last is `true` for a folder that could not be read.
#[derive(Debug, Serialize)]
pub struct Row(String, Kind, u64, u64, bool, bool);

/// What is in a folder, and when `deep` in all folders in it. What has a name in `skip` is left out, with all that is in it. `follow` gives
/// what a link leads to, if the page may see that. A folder behind a link is not gone into: it might lead back. `open`: `fs::read_dir`, once
/// it is sure that the folder is still the same.
pub fn list(
    folder: &Path,
    deep: bool,
    skip: &[EntryName],
    open: impl Fn(&Path) -> io::Result<fs::ReadDir>,
    follow: impl Fn(&Path) -> Option<Metadata>,
) -> io::Result<Vec<Row>> {
    let mut rows: Vec<Row> = vec![];
    // The number of its own row, and none for the first
    let mut left: Vec<(PathBuf, Option<usize>)> = vec![(folder.to_owned(), None)];
    while let Some((at, own)) = left.pop() {
        let inside = match (open(&at), own) {
            (Ok(inside), _) => inside,
            (Err(error), None) => return Err(error),
            (Err(_), Some(own)) => {
                if let Some(row) = rows.get_mut(own) {
                    row.5 = true;
                }
                continue;
            }
        };
        for one in inside {
            // It was taken away just now
            let Ok(one) = one else { continue };
            let name = one.file_name();
            if skip.iter().any(|skip| name == *skip.as_ref()) {
                continue;
            }
            let (path, Ok(itself)) = (one.path(), one.metadata()) else {
                continue;
            };
            let is_link = itself.is_symlink();
            let about = if is_link { follow(&path) } else { Some(itself) };
            let about = about.map_or(
                About {
                    kind: Kind::Other,
                    size: 0,
                    modified: 0,
                    is_link,
                },
                |about| About::of(&about, is_link),
            );
            if rows.len() == LONGEST {
                return Err(io::Error::other(format!(
                    "there are more than {LONGEST} files. Ask for less at once"
                )));
            }
            let way = path.strip_prefix(folder).unwrap_or(&path);
            let way = way.to_string_lossy().into_owned();
            let is_folder = about.kind == Kind::Folder && !is_link;
            rows.push(Row(
                way,
                about.kind,
                about.size,
                about.modified,
                is_link,
                false,
            ));
            if deep && is_folder {
                left.push((path, Some(rows.len() - 1)));
            }
        }
    }
    Ok(rows)
}

/// To read it, with how long it is.
pub fn open(path: &Path) -> io::Result<(fs::File, u64)> {
    // First, for to open a pipe would wait for ever
    let about = fs::metadata(path)?;
    if about.is_dir() {
        return Err(ErrorKind::IsADirectory.into());
    }
    if !about.is_file() {
        return Err(io::Error::new(
            ErrorKind::Unsupported,
            "it is no file but a device",
        ));
    }
    Ok((fs::File::open(path)?, about.len()))
}
/// What was read of a file.
#[derive(Debug)]
pub struct Read {
    pub bytes: Vec<u8>,
    /// Of the whole file.
    pub size: u64,
    /// Another one once the file has been written, or another file has come to its place.
    pub state: String,
}
fn state(about: &Metadata) -> String {
    let nanos = |time: io::Result<SystemTime>| {
        let since = time
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok());
        since.map_or(0, |since| since.as_nanos())
    };
    #[cfg(unix)]
    let number = std::os::unix::fs::MetadataExt::ino(about);
    #[cfg(windows)]
    let number = 0;
    let (written, made) = (nanos(about.modified()), nanos(about.created()));
    format!("{}-{written}-{made}-{number}", about.len())
}
/// All of a file, or `length` bytes `from` there on.
pub fn read((mut file, size): (fs::File, u64), from: u64, length: Option<u64>) -> io::Result<Read> {
    let there = size.saturating_sub(from);
    let length = length.unwrap_or(u64::MAX);
    if there.min(length) > LARGEST {
        return Err(io::Error::new(
            ErrorKind::InvalidInput,
            "it is too large to be read at once. Read it in parts",
        ));
    }
    if from > 0 {
        file.seek(SeekFrom::Start(from))?;
    }
    let room = usize::try_from(there.min(length)).unwrap_or_default();
    let mut bytes = Vec::with_capacity(room);
    // What the system makes up as it is read (`/proc`) says that it has no length
    (&mut file)
        .take(length.min(LARGEST))
        .read_to_end(&mut bytes)?;
    // After it, so that what was written meanwhile shows
    let about = file.metadata()?;
    Ok(Read {
        bytes,
        size: about.len(),
        state: state(&about),
    })
}
/// Several at once: a line with how long each is, and then all of them. One that cannot be read is `null`.
pub fn read_all(files: impl Iterator<Item = io::Result<(fs::File, u64)>>) -> io::Result<Vec<u8>> {
    let mut all = vec![];
    let mut lengths = vec![];
    for file in files {
        let read = file.and_then(|file| read(file, 0, None));
        let bytes = read.ok().map(|read| read.bytes);
        lengths.push(bytes.as_ref().map(Vec::len));
        all.extend(bytes.unwrap_or_default());
        if all.len() as u64 > LARGEST {
            return Err(io::Error::new(
                ErrorKind::InvalidInput,
                "together they are too large. Ask for fewer at once",
            ));
        }
    }
    let mut answer = serde_json::to_vec(&lengths)?;
    answer.push(b'\n');
    answer.append(&mut all);
    Ok(answer)
}
pub fn append(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if fs::metadata(path).is_ok_and(|about| !about.is_file() && !about.is_dir()) {
        return Err(ErrorKind::Unsupported.into());
    }
    let mut file = fs::OpenOptions::new()
        .append(true)
        .create(true)
        .open(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

/// Whether something may come to be at `to`. A folder is never replaced: all that is in it would be gone.
fn is_free(from: &Path, to: &Path, replace: bool) -> io::Result<()> {
    let Ok(there) = fs::symlink_metadata(to) else {
        return Ok(());
    };
    let is_folder = fs::symlink_metadata(from)?.is_dir();
    if replace && !is_folder && !there.is_dir() {
        return Ok(());
    }
    Err(io::Error::new(
        ErrorKind::AlreadyExists,
        "there is something already",
    ))
}
fn is_not_in(from: &Path, to: &Path) -> io::Result<()> {
    if to != from && to.starts_with(from) {
        return Err(io::Error::new(
            ErrorKind::InvalidInput,
            "a folder cannot go into itself",
        ));
    }
    Ok(())
}
/// `as_named`: `to` as it was written. For a disk that takes `A` and `a` for one, `to` is the file that is there: that is only another name.
/// `false`: it is on another disk, and has to be copied.
pub fn rename(from: &Path, to: &Path, as_named: &Path, replace: bool) -> io::Result<bool> {
    is_not_in(from, to)?;
    if from == to {
        let name = as_named.file_name().unwrap_or_default();
        return fs::rename(from, from.with_file_name(name)).map(|()| true);
    }
    is_free(from, to, replace)?;
    match fs::rename(from, to) {
        Err(error) if error.kind() == ErrorKind::CrossesDevices => Ok(false),
        done => done.map(|()| true),
    }
}
/// A folder with all that is in it. Links stay links. It may take long, so others have their turn after each file, and it is sure again
/// each time that both places are still the same.
pub fn copy(reach: &Reach, from: &Path, to: &Path, replace: bool) -> io::Result<()> {
    is_not_in(from, to)?;
    if from == to {
        return Err(ErrorKind::AlreadyExists.into());
    }
    let are_still = |from: &Path, to: &Path| {
        let up = [from, to].map(|path| path.parent().is_some_and(is_still));
        if up == [true, true] {
            Ok(())
        } else {
            Err(moved())
        }
    };
    let mut left = vec![(from.to_owned(), to.to_owned())];
    while let Some((from, to)) = left.pop() {
        let turn = reach.together();
        are_still(&from, &to)?;
        is_free(&from, &to, replace)?;
        let kind = fs::symlink_metadata(&from)?.file_type();
        if kind.is_symlink() {
            drop(turn);
            let _turn = reach.alone();
            are_still(&from, &to)?;
            is_free(&from, &to, replace)?;
            link(&from, &to)?;
        } else if kind.is_dir() {
            fs::create_dir(&to)?;
            for one in fs::read_dir(&from)? {
                let one = one?;
                left.push((one.path(), to.join(one.file_name())));
            }
        } else if kind.is_file() {
            // What was there stays until all of it has been copied
            let beside = beside(&to);
            let done = fs::copy(&from, &beside).and_then(|_| fs::rename(&beside, &to));
            if done.is_err() {
                let _ = fs::remove_file(&beside);
            }
            done?;
        } else {
            return Err(io::Error::new(
                ErrorKind::Unsupported,
                format!("{} is a device", from.display()),
            ));
        }
    }
    Ok(())
}
/// Something else has come to where a folder was.
pub fn moved() -> io::Error {
    let why = "the folder was moved in the meantime";
    io::Error::new(ErrorKind::PermissionDenied, why)
}
fn link(from: &Path, to: &Path) -> io::Result<()> {
    let leads = fs::read_link(from)?;
    // What was there stays when no link can be made: not every disk has them
    let beside = beside(to);
    #[cfg(unix)]
    std::os::unix::fs::symlink(leads, &beside)?;
    // Windows wants the person to be allowed to make them, and says so when they are not
    #[cfg(windows)]
    {
        use std::os::windows::fs::{FileTypeExt, symlink_dir, symlink_file};
        if fs::symlink_metadata(from)?.file_type().is_symlink_dir() {
            symlink_dir(leads, &beside)?;
        } else {
            symlink_file(leads, &beside)?;
        }
    }
    fs::rename(&beside, to).inspect_err(|_| {
        let _ = remove(&beside);
    })
}
/// For good. Of a link only itself.
pub fn remove(path: &Path) -> io::Result<()> {
    let about = fs::symlink_metadata(path)?;
    if about.is_dir() {
        return fs::remove_dir_all(path);
    }
    // On Windows, a link to a folder is a folder
    fs::remove_file(path).or_else(|error| {
        if cfg!(windows) && about.is_symlink() {
            fs::remove_dir(path)
        } else {
            Err(error)
        }
    })
}
