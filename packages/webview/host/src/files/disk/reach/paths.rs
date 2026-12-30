//! What a path is: where it leads, and whether it is the same one as another.
use std::io::ErrorKind;
use std::path::{Component, Path, PathBuf};
use std::{fs, io, iter};

use crate::names::DiskPath;

pub(super) fn refused(path: &Path, what: &str) -> io::Error {
    let path = path.display();
    io::Error::new(
        ErrorKind::PermissionDenied,
        format!(
            "the app may not {what} {path}. The person can choose it, or `files.{what}` can name its folder"
        ),
    )
}

/// A whole path, with nothing in it that has another meaning.
pub(super) fn plain(path: &DiskPath) -> io::Result<&Path> {
    let path = Path::new(path.as_ref());
    let wrong = |why: &str| {
        let text = format!("{}: {why}", path.display());
        io::Error::new(ErrorKind::InvalidInput, text)
    };
    if !path.is_absolute() {
        return Err(wrong("it has to be a whole path"));
    }
    if path.components().any(|part| part == Component::ParentDir) {
        return Err(wrong("it cannot have .. in it"));
    }
    #[cfg(windows)]
    {
        use std::path::Prefix;
        let is_strange = path.components().any(|part| match part {
            Component::Prefix(prefix) => {
                matches!(prefix.kind(), Prefix::DeviceNS(_) | Prefix::Verbatim(_))
            }
            // A part of a file that nobody sees
            Component::Normal(name) => {
                let name = name.to_string_lossy();
                // Or several at once, or another name than it seems: Windows leaves out what is at the end
                name.contains([':', '*', '?', '"', '<', '>', '|']) || name.ends_with(['.', ' '])
            }
            Component::RootDir | Component::CurDir | Component::ParentDir => false,
        });
        if is_strange {
            return Err(wrong("it is no file or folder"));
        }
    }
    Ok(path)
}

/// The computer that a path of Windows is on, when it is another one.
#[cfg(windows)]
pub(super) fn server_of(path: &Path) -> Option<String> {
    use std::path::Prefix;
    match path.components().next() {
        Some(Component::Prefix(prefix)) => match prefix.kind() {
            Prefix::UNC(server, _) | Prefix::VerbatimUNC(server, _) => {
                Some(server.to_string_lossy().to_lowercase())
            }
            // A disk without a letter
            Prefix::Verbatim(name) if name.to_string_lossy().starts_with("Volume{") => None,
            // There are more ways to say it, and nobody needs them
            Prefix::DeviceNS(name) | Prefix::Verbatim(name) => {
                Some(format!(r"\{}", name.to_string_lossy()))
            }
            Prefix::VerbatimDisk(_) | Prefix::Disk(_) => None,
        },
        Some(
            Component::RootDir | Component::CurDir | Component::ParentDir | Component::Normal(_),
        )
        | None => None,
    }
}

#[cfg(unix)]
pub(super) fn server_of(_: &Path) -> Option<String> {
    None
}

/// Where it really is, without links. What is not there yet has the place that it would get.
pub fn settled(path: &Path) -> io::Result<PathBuf> {
    match fs::canonicalize(path) {
        Err(error) if error.kind() == ErrorKind::NotFound => {
            // A link to nothing: what is written there would come to be somewhere else
            if fs::symlink_metadata(path).is_ok() {
                return Err(error);
            }
            match (path.parent(), path.file_name()) {
                (Some(folder), Some(name)) => Ok(settled(folder)?.join(name)),
                _ => Err(error),
            }
        }
        found => found,
    }
}

/// Whether the folder that it is in is still where it was, and no link has come into the way.
pub fn is_still(path: &Path) -> bool {
    settled(path).is_ok_and(|now| now == path)
}

/// More links than that lead round and round.
pub(super) const MOST_LINKS: usize = 40;

/// The same place, by where the first link on the way leads. Nothing behind the link is touched.
pub(super) fn through(path: &Path) -> Option<PathBuf> {
    let mut at = PathBuf::new();
    let mut parts = path.components();
    while let Some(part) = parts.next() {
        at.push(part);
        if !matches!(part, Component::Normal(_)) || !fs::symlink_metadata(&at).ok()?.is_symlink() {
            continue;
        }
        let leads = fs::read_link(&at).ok()?;
        at.pop();
        let mut leads = leads.as_path();
        while let Ok(rest) = leads.strip_prefix("..") {
            at.pop();
            leads = rest;
        }
        at.push(leads);
        at.push(parts.as_path());
        return Some(at);
    }
    None
}

/// Whether a link on the way does, without going there.
pub fn leads_to_another_computer(path: &Path) -> bool {
    let own = server_of(path);
    cfg!(windows)
        && iter::successors(through(path), |one| {
            // No further, once it is there
            (server_of(one) == own).then(|| through(one)).flatten()
        })
        .take(MOST_LINKS)
        .any(|one| server_of(&one) != own)
}

/// The path, and all others that its links make of it.
pub(super) fn ways(path: &Path) -> Vec<PathBuf> {
    let next = |path: &PathBuf| through(path);
    let all = iter::successors(Some(path.to_owned()), next);
    let mut all: Vec<_> = all.take(MOST_LINKS).collect();
    all.extend(settled(path));
    all
}

pub(super) fn lower(path: &Path) -> String {
    path.to_string_lossy().to_lowercase()
}

/// What tells a file or a folder from all others, whatever it is called.
#[cfg(unix)]
#[derive(Eq, PartialEq)]
pub struct Id(u64, u64);

#[cfg(unix)]
impl Id {
    pub fn of(path: &Path) -> Option<Self> {
        use std::os::unix::fs::MetadataExt as _;
        let about = fs::symlink_metadata(path).ok()?;
        Some(Self(about.dev(), about.ino()))
    }

    pub fn of_file(file: &fs::File) -> Option<Self> {
        use std::os::unix::fs::MetadataExt as _;
        let about = file.metadata().ok()?;
        Some(Self(about.dev(), about.ino()))
    }
}

#[cfg(windows)]
#[derive(Eq, PartialEq)]
pub struct Id(same_file::Handle);

#[cfg(windows)]
impl Id {
    pub fn of(path: &Path) -> Option<Self> {
        let about = fs::symlink_metadata(path).ok()?;
        // It would be of what the link leads to
        let handle = || same_file::Handle::from_path(path).ok();
        (!about.is_symlink()).then(handle)?.map(Self)
    }

    pub fn of_file(file: &fs::File) -> Option<Self> {
        let file = file.try_clone().ok()?;
        same_file::Handle::from_file(file).ok().map(Self)
    }
}

/// As people write it: Windows puts `\\?\` before the real place of a file.
pub fn written(path: &Path) -> String {
    let text = path.to_string_lossy();
    if cfg!(windows) {
        if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
            return format!(r"\\{rest}");
        }
        if let Some(rest) = text.strip_prefix(r"\\?\") {
            return rest.to_owned();
        }
    }
    text.into_owned()
}
