//! The files that a page may touch: those that the person chose for it or opened it with, and no others. The page knows them by
//! a number and a name, never by where they are.
pub mod disk;

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::host::asked::{Inside, Range};
use crate::names::EntryName;

/// What the page knows a file by. Only `Files::give` makes one that stands for a file.
#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(transparent)]
pub struct FileNumber(usize);
impl FromStr for FileNumber {
    type Err = String;
    fn from_str(text: &str) -> Result<Self, String> {
        let number = text.parse().map(Self);
        number.map_err(|_| "it has no number of a file".into())
    }
}

/// What a page has, for another window of the app. It is there no more than it is here.
#[derive(Clone)]
pub struct Handle {
    /// All links on the way were followed when the person gave it.
    pub path: PathBuf,
    pub is_for_reading: bool,
}
/// Of one window.
#[derive(Default)]
pub struct Files {
    given: Mutex<List>,
    /// For an app that uses files by where they are: some of them stay as they are, whoever gives them.
    disk: Option<disk::Shared>,
}
/// Both ways, for a folder may have many files.
#[derive(Default)]
struct List {
    paths: Vec<PathBuf>,
    numbers: HashMap<PathBuf, FileNumber>,
    /// Those that the page may read, and not change.
    for_reading: HashSet<FileNumber>,
    /// How each was when the page last read or wrote it.
    known: HashMap<usize, State>,
}

/// It tells whether a file has changed, without a look at what is in it.
type State = (SystemTime, u64);
fn state(path: &Path) -> io::Result<State> {
    let about = fs::metadata(path)?;
    Ok((about.modified()?, about.len()))
}

/// What is in a file, and the state that belongs to it. Another program may write it at this moment, and is given a little time to end.
/// If it takes longer, the state is the older one of the two, so that the page sees a file that has changed since.
fn settled<S: PartialEq, T>(
    state: impl Fn() -> io::Result<S>,
    read: impl Fn() -> io::Result<T>,
) -> io::Result<(T, S)> {
    let mut before = state()?;
    for _ in 0..5 {
        let all = read()?;
        let after = state()?;
        if after == before {
            return Ok((all, before));
        }
        before = after;
        std::thread::sleep(Duration::from_millis(5));
    }
    Ok((read()?, before))
}

/// When the file was last written, in milliseconds as a page counts them.
fn in_millis(at: SystemTime) -> u64 {
    let since = at.duration_since(UNIX_EPOCH);
    let millis = since.map_or(0, |time| time.as_millis());
    u64::try_from(millis).unwrap_or(u64::MAX)
}

/// Windows writes a path that it has looked up as `\\?\C:\a.txt`, which many programs do not take. Only a long one needs it.
pub fn usual(path: String) -> String {
    const LONGEST: usize = 259;
    let short = match path.strip_prefix(r"\\?\") {
        Some(rest) if rest.as_bytes().get(1) == Some(&b':') => rest.to_owned(),
        Some(rest) => match rest.strip_prefix(r"UNC\") {
            Some(rest) => format!(r"\\{rest}"),
            None => return path,
        },
        None => return path,
    };
    if short.encode_utf16().count() > LONGEST {
        path
    } else {
        short
    }
}

impl Files {
    pub fn new(disk: Option<disk::Shared>) -> Self {
        Self {
            disk,
            ..Self::default()
        }
    }
    /// Lets the page touch the file from now on. The same file has the same number.
    pub fn give(&self, path: &Path) -> FileNumber {
        self.take_over(&Handle {
            path: as_it_is(path),
            is_for_reading: false,
        })
    }
    /// Lets the page read the file. One that it may change already stays so.
    pub fn give_for_reading(&self, path: &Path) -> FileNumber {
        self.take_over(&Handle {
            path: as_it_is(path),
            is_for_reading: true,
        })
    }
    /// The path is not looked up again: a link that has come to its place since would lead to what nobody has given.
    pub fn take_over(&self, handle: &Handle) -> FileNumber {
        let Handle {
            path,
            is_for_reading,
        } = handle.clone();
        let mut given = self.list();
        if let Some(number) = given.numbers.get(&path).copied() {
            if !is_for_reading {
                given.for_reading.remove(&number);
            }
            return number;
        }
        let number = FileNumber(given.paths.len());
        given.paths.push(path.clone());
        given.numbers.insert(path, number);
        if is_for_reading {
            given.for_reading.insert(number);
        }
        number
    }
    fn list(&self) -> MutexGuard<'_, List> {
        self.given.lock().unwrap_or_else(PoisonError::into_inner)
    }
    /// These, for another window of the app. Only what this page may touch itself can be handed on.
    pub fn handles(&self, numbers: &[FileNumber]) -> io::Result<Vec<Handle>> {
        let handle = |number: &FileNumber| self.handle(*number);
        numbers.iter().map(handle).collect()
    }
    /// Where it is. The page never comes to know it, but the helper of the app does.
    pub fn path(&self, number: FileNumber) -> io::Result<PathBuf> {
        let path = self.list().paths.get(number.0).cloned();
        let no = |why| io::Error::new(io::ErrorKind::PermissionDenied, why);
        let path = path.ok_or_else(|| no("not given to the page"))?;
        // Such a page can move things. A link in the place of what it was given would lead somewhere else
        if self.disk.is_some() && disk::settled(&path)? != path {
            return Err(no("something else has come to where it was"));
        }
        Ok(path)
    }
    /// Where it is, and whether the page may only read it.
    pub fn handle(&self, number: FileNumber) -> io::Result<Handle> {
        Ok(Handle {
            path: self.path(number)?,
            is_for_reading: self.is_for_reading(number),
        })
    }
    pub fn is_for_reading(&self, number: FileNumber) -> bool {
        self.list().for_reading.contains(&number)
    }
    /// `path`: the one with this number, or what lies in it. `is_going`: it is to be taken away.
    fn may_change(&self, number: FileNumber, path: &Path, is_going: bool) -> io::Result<()> {
        let is_closed = |disk: &disk::Shared| !disk.may_change(path, is_going);
        if self.is_for_reading(number) || self.disk.as_ref().is_some_and(is_closed) {
            let why = "the page may only read it";
            return Err(io::Error::new(io::ErrorKind::PermissionDenied, why));
        }
        Ok(())
    }
    /// The path when nothing is there yet.
    pub fn not_there(&self, number: FileNumber) -> Option<PathBuf> {
        self.path(number).ok().filter(|path| !path.exists())
    }
    /// For another program. The page never learns it.
    pub fn usual_path(&self, number: FileNumber) -> io::Result<String> {
        let path = self.path(number)?.into_os_string().into_string();
        path.map(usual)
            .map_err(|_| io::Error::other("the name of the file is no text"))
    }
    /// What is in a folder. A link to somewhere else is left out: the person has not chosen that.
    pub fn inside(&self, number: FileNumber) -> io::Result<Vec<PathBuf>> {
        let folder = self.path(number)?;
        let mut paths = vec![];
        for one in fs::read_dir(&folder)? {
            let path = one?.path();
            if lies_in(&path, &folder) {
                paths.push(path);
            }
        }
        Ok(paths)
    }
    /// A file or a folder right in a folder.
    pub fn within(&self, number: FileNumber, what: &Inside) -> io::Result<PathBuf> {
        let path = in_folder(&self.path(number)?, &what.name)?;
        if what.create && !path.exists() {
            self.may_change(number, &path, false)?;
            if what.is_folder {
                fs::create_dir(&path)?;
            } else {
                fs::File::create_new(&path)?;
            }
        }
        match (fs::metadata(&path)?.is_dir(), what.is_folder) {
            (true, false) => Err(io::ErrorKind::IsADirectory.into()),
            (false, true) => Err(io::ErrorKind::NotADirectory.into()),
            _ => Ok(path),
        }
    }
    pub fn remove(&self, number: FileNumber, what: &Inside) -> io::Result<()> {
        let path = in_folder(&self.path(number)?, &what.name)?;
        self.may_change(number, &path, true)?;
        match (fs::symlink_metadata(&path)?.is_dir(), what.recursive) {
            (true, true) => fs::remove_dir_all(path),
            (true, false) => fs::remove_dir(path),
            (false, _) => fs::remove_file(path),
        }
    }
    /// The names on the way from a folder to what lies in it, or nothing when it lies elsewhere.
    pub fn way(&self, folder: FileNumber, to: FileNumber) -> io::Result<Option<Vec<String>>> {
        let (folder, to) = (self.path(folder)?, self.path(to)?);
        Ok(to.strip_prefix(folder).ok().map(|way| {
            let names = way.iter().map(|name| name.to_string_lossy().into_owned());
            names.collect()
        }))
    }
    /// What is in the file, or in a part of it, and when it was written.
    pub fn read(&self, number: FileNumber, range: Range) -> io::Result<(disk::Read, u64)> {
        let path = self.path(number)?;
        let (read, now) = settled(|| state(&path), || disk::read(&path, range))?;
        self.list().known.insert(number.0, now);
        Ok((read, in_millis(now.0)))
    }
    /// Not when another window or another app has written it since the page last had it: that would be lost, and nobody would know.
    pub fn write(&self, number: FileNumber, bytes: &[u8]) -> io::Result<()> {
        let now = state(&self.path(number)?).ok();
        let known = self.list().known.get(&number.0).copied();
        // One that is gone takes nothing with it, and one that the page never read was chosen to be written over
        if now.is_some() && known.is_some() && now != known {
            return Err(io::Error::new(
                io::ErrorKind::ResourceBusy,
                "the file has changed since it was read",
            ));
        }
        self.overwrite(number, bytes)
    }
    pub fn overwrite(&self, number: FileNumber, bytes: &[u8]) -> io::Result<()> {
        let path = self.path(number)?;
        self.may_change(number, &path, false)?;
        write_beside(&path, bytes)?;
        if let Ok(now) = state(&path) {
            self.list().known.insert(number.0, now);
        }
        Ok(())
    }
}
/// With all links followed. One that is not there yet has no other name than this.
fn as_it_is(path: &Path) -> PathBuf {
    disk::settled(path).unwrap_or_else(|_| path.to_owned())
}
/// Also when it is a link: what it leads to has to lie there.
fn lies_in(path: &Path, folder: &Path) -> bool {
    // To ask another computer where the link leads would already tell it who asks
    !disk::leads_to_another_computer(path)
        && path
            .canonicalize()
            .is_ok_and(|path| path.starts_with(folder))
}
fn in_folder(folder: &Path, name: &EntryName) -> io::Result<PathBuf> {
    let path = folder.join(name.as_ref());
    if fs::symlink_metadata(&path).is_ok() && !lies_in(&path, folder) {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    Ok(path)
}
/// How what is only there for a moment begins.
pub const BESIDE: &str = ".okeru-";
/// A new name in the same folder. Nobody can know it before, and two that write the same file do not meet.
pub fn beside(path: &Path) -> PathBuf {
    use std::hash::{BuildHasher, RandomState};
    let word = RandomState::new().hash_one(std::process::id());
    path.with_file_name(format!("{BESIDE}{word:016x}.part"))
}
/// Writes beside the file and takes its place, so that a half-written file is never left.
pub fn write_beside(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let beside = beside(path);
    let done = (|| {
        // Never through a link that somebody has put there
        let mut file = fs::File::create_new(&beside)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        if let Ok(before) = fs::metadata(path) {
            fs::set_permissions(&beside, before.permissions())?;
        }
        fs::rename(&beside, path)
    })();
    if done.is_err() {
        // The file itself is as it was. What is left beside it is of no use
        let _ = fs::remove_file(&beside);
    }
    done
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;

    use super::*;

    fn folder(name: &str) -> PathBuf {
        let folder =
            std::env::temp_dir().join(format!("okeru-webview-{name}-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        folder
    }

    #[test]
    fn a_file_is_read_again_when_it_was_written_in_the_meantime() {
        // Emptied and then written, as most programs do it
        let sizes = Cell::new(0);
        let state = || {
            let size = [0, 2].get(sizes.get()).copied().unwrap_or(2);
            sizes.set(sizes.get() + 1);
            Ok(size)
        };
        let reads = Cell::new(0);
        let read = || {
            reads.set(reads.get() + 1);
            Ok(reads.get())
        };
        assert_eq!(settled(state, read).unwrap(), (2, 2));
        // One that never comes to rest is not waited for
        let always = Cell::new(0);
        let changing = || {
            always.set(always.get() + 1);
            Ok(always.get())
        };
        assert_eq!(settled(changing, || Ok("a")).unwrap(), ("a", 6));
    }

    #[test]
    fn a_file_is_read_and_written_in_its_place() {
        let folder = folder("write");
        let path = folder.join("a.txt");
        fs::write(&path, "one").unwrap();
        let files = Files::default();
        let number = files.give(&path);
        assert_eq!(
            files.give(
                &folder
                    .join("../")
                    .join(folder.file_name().unwrap())
                    .join("a.txt")
            ),
            number
        );
        assert_eq!(
            files.read(number, Range::default()).unwrap().0.bytes,
            b"one"
        );
        files.write(number, b"two").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"two");
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn what_somebody_else_wrote_is_not_lost() {
        let folder = folder("both");
        let path = folder.join("a.txt");
        fs::write(&path, "one").unwrap();
        let (here, there) = (Files::default(), Files::default());
        let (mine, theirs) = (here.give(&path), there.give(&path));
        here.read(mine, Range::default()).unwrap();
        there.read(theirs, Range::default()).unwrap();
        there.write(theirs, b"theirs").unwrap();
        there.write(theirs, b"theirs again").unwrap();
        let error = here.write(mine, b"mine").unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::ResourceBusy);
        assert_eq!(fs::read(&path).unwrap(), b"theirs again");
        here.overwrite(mine, b"mine").unwrap();
        here.write(mine, b"mine again").unwrap();
        assert!(there.write(theirs, b"theirs").is_err());
        // Whoever has read it knows what it writes over
        there.read(theirs, Range::default()).unwrap();
        there.write(theirs, b"theirs").unwrap();
        fs::remove_file(&path).unwrap();
        here.write(mine, b"new").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"new");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn what_was_not_given_is_not_touched() {
        let files = Files::default();
        let error = files.read(FileNumber(0), Range::default()).unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::PermissionDenied);
        assert!(files.write(FileNumber(3), b"").is_err());
    }

    fn named(name: &str) -> Inside {
        serde_json::from_value(serde_json::json!({ "name": name })).unwrap()
    }

    #[test]
    fn a_folder_gives_only_what_lies_in_it() {
        let own = folder("within");
        fs::write(own.join("a.txt"), "a").unwrap();
        let files = Files::default();
        let number = files.give(&own);
        assert_eq!(
            files.within(number, &named("b")).unwrap_err().kind(),
            io::ErrorKind::NotFound
        );
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink("/etc", own.join("out")).unwrap();
            assert_eq!(files.inside(number).unwrap().len(), 1);
            for denied in [
                files.within(number, &named("out")).map(drop),
                files.remove(number, &named("out")),
            ] {
                assert_eq!(denied.unwrap_err().kind(), io::ErrorKind::PermissionDenied);
            }
        }
        let sub = Inside {
            is_folder: true,
            create: true,
            ..named("sub")
        };
        let sub = files.give(&files.within(number, &sub).unwrap());
        let file = Inside {
            create: true,
            ..named("c.txt")
        };
        let file = files.give(&files.within(sub, &file).unwrap());
        assert_eq!(files.way(number, file).unwrap().unwrap(), ["sub", "c.txt"]);
        assert_eq!(files.way(sub, number).unwrap(), None);
        assert_eq!(
            files.within(number, &named("sub")).unwrap_err().kind(),
            io::ErrorKind::IsADirectory
        );
        assert_eq!(
            files.remove(number, &named("sub")).unwrap_err().kind(),
            io::ErrorKind::DirectoryNotEmpty
        );
        fs::remove_dir_all(own).unwrap();
    }
}
