//! The folder with the script is written into the `Path` of the person, behind all others. Windows gives it to the terminals that are
//! opened from then on.
use std::io;
use std::path::{Path, PathBuf};

use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::{
    HWND_BROADCAST, SMTO_ABORTIFHUNG, SendMessageTimeoutW, WM_SETTINGCHANGE,
};
use windows::core::w;
use windows_registry::{CURRENT_USER, Type};

use super::first;
use crate::app::store;
use crate::names::CommandName;

const PATH: &str = "Path";

fn wrong(error: impl std::error::Error + Send + Sync + 'static) -> io::Error {
    io::Error::other(error)
}
/// What is written there, and whether it has names such as `%USERPROFILE%` in it. Those have to stay names.
pub(super) fn read() -> io::Result<(String, bool)> {
    let own = CURRENT_USER.create("Environment").map_err(wrong)?;
    match own.get_type(PATH) {
        Ok(Type::String) => Ok((own.get_string(PATH).map_err(wrong)?, false)),
        Ok(Type::ExpandString) => Ok((own.get_string(PATH).map_err(wrong)?, true)),
        // Whatever it is, it is not to be written over
        Ok(_) => Err(io::Error::other("the Path of Windows is not a text")),
        Err(error) if io::Error::from(error.clone()).kind() == io::ErrorKind::NotFound => {
            Ok((String::new(), true))
        }
        Err(error) => Err(wrong(error)),
    }
}
fn write(path: &str, has_names: bool) -> io::Result<()> {
    let own = CURRENT_USER.create("Environment").map_err(wrong)?;
    let done = if has_names {
        own.set_expand_string(PATH, path)
    } else {
        own.set_string(PATH, path)
    };
    done.map_err(wrong)?;
    // SAFETY: the text ends with a zero and is there for as long as the program runs.
    unsafe {
        SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            WPARAM(0),
            LPARAM(w!("Environment").as_ptr() as isize),
            SMTO_ABORTIFHUNG,
            1000,
            None,
        );
    }
    Ok(())
}
fn is_same(part: &str, folder: &str) -> bool {
    let plain = |text: &str| text.trim_matches('"').trim_end_matches('\\').to_lowercase();
    plain(part) == plain(folder)
}
fn has(path: &str, folder: &str) -> bool {
    path.split(';').any(|part| is_same(part, folder))
}
fn with(path: &str, folder: &str) -> String {
    let before = path.trim_end_matches(';');
    if before.is_empty() {
        folder.to_owned()
    } else {
        format!("{before};{folder}")
    }
}
fn without(path: &str, folder: &str) -> String {
    let others = path.split(';').filter(|part| !is_same(part, folder));
    others.collect::<Vec<_>>().join(";")
}
/// As people write it: `canonicalize` puts `\\?\` in front, which terminals do not take.
fn folder_of(own: &Path) -> io::Result<String> {
    let folder = own.parent().and_then(Path::to_str);
    let folder = folder.ok_or_else(|| io::Error::other("the folder has no name in text"))?;
    let folder = folder.strip_prefix(r"\\?\").unwrap_or(folder);
    if folder.contains([';', '%']) || folder.starts_with("UNC") {
        return Err(io::Error::other(
            "the folder of the app cannot be in the Path",
        ));
    }
    Ok(folder.to_owned())
}

pub fn is_set(name: &CommandName, own: &Path) -> bool {
    if store::is_from() {
        return store::has_command(name.as_ref());
    }
    let folder = folder_of(own);
    folder.is_ok_and(|folder| read().is_ok_and(|(path, _)| has(&path, &folder)))
}
pub fn other(name: &CommandName, own: &Path) -> Option<PathBuf> {
    // Whichever it is, nothing is put before it
    if store::is_from() {
        return None;
    }
    let endings = std::env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".into());
    let files: Vec<_> = endings
        .split(';')
        .map(|ending| format!("{}{ending}", name.as_ref()))
        .collect();
    let path = std::env::var_os("PATH").unwrap_or_default();
    // The app may have been opened by a terminal that still knows of it
    let own = folder_of(own).unwrap_or_default();
    let folders = std::env::split_paths(&path);
    let others = folders.filter(|one| one.to_str().is_none_or(|one| !is_same(one, &own)));
    first(others, &files)
}
pub fn add(name: &CommandName, own: &Path) -> io::Result<()> {
    if store::is_from() {
        return Err(store::set_command());
    }
    if !own
        .with_file_name(format!("{}.cmd", name.as_ref()))
        .is_file()
    {
        return Err(io::ErrorKind::NotFound.into());
    }
    let (path, has_names) = read()?;
    write(&with(&path, &folder_of(own)?), has_names)
}
pub fn remove(_: &CommandName, own: &Path) -> io::Result<()> {
    if store::is_from() {
        return Err(store::set_command());
    }
    let (path, has_names) = read()?;
    write(&without(&path, &folder_of(own)?), has_names)
}
/// Before the app is removed.
pub fn forget(name: Option<&CommandName>) {
    if let Some(name) = name {
        let _ = super::set(name, false);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_its_own_folder_comes_and_goes() {
        let before = r"%USERPROFILE%\bin;C:\Other App\bin;";
        let after = with(before, r"C:\a\bin");
        assert_eq!(after, r"%USERPROFILE%\bin;C:\Other App\bin;C:\a\bin");
        assert!(has(&after, r"c:\A\bin\") && !has(&after, r"C:\a"));
        assert_eq!(without(&after, r"C:\A\bin"), before.trim_end_matches(';'));
        assert_eq!(with("", r"C:\a\bin"), r"C:\a\bin");
        assert_eq!(without(r"C:\a\bin", r"C:\a\bin"), "");
        folder_of(Path::new(r"C:\a;b\bin\notes")).unwrap_err();
        let folder = folder_of(Path::new(r"\\?\C:\a b\bin\notes"));
        assert_eq!(folder.unwrap(), r"C:\a b\bin");
    }
}
