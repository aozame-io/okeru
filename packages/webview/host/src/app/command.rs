//! The word that opens the app in a terminal, such as `notes .`. `pack()` lays a script with this name beside the app (`src/command.ts`),
//! and it does nothing until the person wants it: then it is put where terminals look. A command of another app is never taken away.
#[cfg(unix)]
#[path = "command/unix.rs"]
mod place;
#[cfg(windows)]
#[path = "command/windows.rs"]
mod place;

use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};

#[cfg(windows)]
pub use place::forget;

use crate::names::CommandName;

fn own(name: &CommandName) -> io::Result<PathBuf> {
    let beside = crate::folder().map_err(|error| io::Error::other(error.to_string()))?;
    Ok(beside.join("bin").join(name.as_ref()))
}

pub fn is_set(name: &CommandName) -> bool {
    own(name).is_ok_and(|own| place::is_set(name, &own))
}

pub fn set(name: &CommandName, wanted: bool) -> io::Result<()> {
    let own = own(name)?;
    if place::is_set(name, &own) == wanted {
        return Ok(());
    }
    if wanted {
        if let Some(other) = place::other(name, &own) {
            return Err(io::Error::new(
                ErrorKind::AlreadyExists,
                format!("{} is there already", other.display()),
            ));
        }
        place::add(name, &own)
    } else {
        place::remove(name, &own)
    }
}

/// The first one of these files that is there, in the order in which a terminal looks.
fn first(folders: impl Iterator<Item = PathBuf>, files: &[String]) -> Option<PathBuf> {
    let mut all = folders.flat_map(|folder| files.iter().map(move |file| folder.join(file)));
    all.find(|path| is_there(path))
}

/// A link that leads nowhere is left from an app that is gone.
fn is_there(path: &Path) -> bool {
    path.is_file()
}
