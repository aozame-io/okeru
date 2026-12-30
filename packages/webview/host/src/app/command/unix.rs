//! A link to the script. On Linux it is in a folder of the person. A Mac looks into none of those, so it is where all people of the
//! computer have it, and the Mac asks for the password.
use std::io::ErrorKind;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
#[cfg(not(target_os = "linux"))]
use std::process::Command;
use std::{env, fs, io};

use super::first;
use crate::names::CommandName;

fn place(name: &CommandName) -> io::Result<PathBuf> {
    if cfg!(target_os = "macos") {
        return Ok(Path::new("/usr/local/bin").join(name.as_ref()));
    }
    let home = env::var_os("HOME").ok_or(ErrorKind::NotFound)?;
    Ok(Path::new(&home).join(".local/bin").join(name.as_ref()))
}

pub fn is_set(name: &CommandName, own: &Path) -> bool {
    place(name).is_ok_and(|place| place.read_link().is_ok_and(|to| to == own))
}

/// A Mac tells an app less than a terminal of where commands are.
pub fn other(name: &CommandName, _: &Path) -> Option<PathBuf> {
    let usual = ["/usr/local/bin", "/opt/homebrew/bin", "/usr/bin", "/bin"];
    let path = env::var_os("PATH").unwrap_or_default();
    let place = place(name).ok()?;
    let folders = place.parent().map(Path::to_owned).into_iter();
    let folders = folders
        .chain(env::split_paths(&path))
        .chain(usual.map(PathBuf::from));
    first(folders, &[name.as_ref().to_owned()])
}

pub fn add(name: &CommandName, own: &Path) -> io::Result<()> {
    if !own.is_file() {
        return Err(ErrorKind::NotFound.into());
    }
    // Opened from the disk that it came on, a Mac shows it in a place that is gone soon
    #[cfg(target_os = "macos")]
    if own.starts_with("/Volumes") || own.iter().any(|part| part == "AppTranslocation") {
        return Err(io::Error::other(
            "the app has to be among the applications first",
        ));
    }
    let place = place(name)?;
    let link = || -> io::Result<()> {
        if let Some(folder) = place.parent() {
            fs::create_dir_all(folder)?;
        }
        // It leads nowhere, for `other` has found nothing
        if place.is_symlink() {
            fs::remove_file(&place)?;
        }
        symlink(own, &place)
    };
    allowed(
        link(),
        "[ -L \"$1\" ] && [ ! -e \"$1\" ] && rm \"$1\"; mkdir -p \"${1%/*}\" && [ ! -e \"$1\" ] && ln -s \"$2\" \"$1\"",
        &place,
        own,
    )
}

pub fn remove(name: &CommandName, own: &Path) -> io::Result<()> {
    let place = place(name)?;
    let script = "[ \"$(readlink \"$1\")\" = \"$2\" ] && rm \"$1\"";
    allowed(fs::remove_file(&place), script, &place, own)
}

/// Does it once more with the password of an administrator, when it was not allowed. `$1` in the script is the link, and `$2` the app.
#[cfg(target_os = "macos")]
fn allowed(done: io::Result<()>, script: &str, place: &Path, own: &Path) -> io::Result<()> {
    if !matches!(&done, Err(error) if error.kind() == ErrorKind::PermissionDenied) {
        return done;
    }
    // Each word is put in quotes by the Mac itself
    let ask = "do shell script \"/bin/sh -c \" & quoted form of item 1 of argv & \" sh \" & quoted form of item 2 of argv & \" \" & quoted form of item 3 of argv with administrator privileges";
    let said = Command::new("/usr/bin/osascript")
        .args(["-e", "on run argv", "-e", ask, "-e", "end run", script])
        .args([place, own])
        .output()?;
    if said.status.success() {
        return Ok(());
    }
    let why = String::from_utf8_lossy(&said.stderr).trim().to_owned();
    // What a Mac says when the person has pressed Cancel
    let kind = if why.contains("-128") {
        ErrorKind::Interrupted
    } else {
        ErrorKind::PermissionDenied
    };
    Err(io::Error::new(kind, why))
}

#[cfg(not(target_os = "macos"))]
fn allowed(done: io::Result<()>, _: &str, _: &Path, _: &Path) -> io::Result<()> {
    done
}
