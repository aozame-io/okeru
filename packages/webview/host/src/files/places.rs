//! Where a file is once all links are followed, and whether that is still in its folder.
use std::path::{Path, PathBuf};
use std::{fs, io};

use super::disk;
use crate::names::EntryName;

/// With all links followed. One that is not there yet has no other name than this.
pub(super) fn as_it_is(path: &Path) -> PathBuf {
    disk::settled(path).unwrap_or_else(|_| path.to_owned())
}

/// Also when it is a link: what it leads to has to lie there.
pub(super) fn lies_in(path: &Path, folder: &Path) -> bool {
    // To ask another computer where the link leads would already tell it who asks
    !disk::leads_to_another_computer(path)
        && path
            .canonicalize()
            .is_ok_and(|path| path.starts_with(folder))
}

pub(super) fn in_folder(folder: &Path, name: &EntryName) -> io::Result<PathBuf> {
    let path = folder.join(name.as_ref());
    if fs::symlink_metadata(&path).is_ok() && !lies_in(&path, folder) {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    Ok(path)
}
