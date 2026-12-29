//! What the app is opened with: `<this> [--hidden] [--open=/new] [--file-menu=0] [file…]`. It also goes from an app that is opened again to the one that
//! runs, as JSON.
use crate::login::HIDDEN;
use serde::{Deserialize, Serialize};
use std::ffi::OsString;
use std::path::PathBuf;

/// Before the address of a page of the app. The entries in the menu of its icon (`shortcuts` of the manifest) have it.
pub const OPEN: &str = "--open=";
/// Before the number of an entry of the app in the menu of a file. Windows would change an address: it has `%`.
const MENU: &str = "--file-menu=";

#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub struct Launch {
    /// Anybody can write this, so it is looked at (`About::page`) before it is opened.
    pub open: Option<String>,
    /// Which entry of `fileMenu` was chosen for the files.
    #[serde(default)]
    pub menu: Option<usize>,
    pub files: Vec<PathBuf>,
}
impl Launch {
    /// Also whether the window is not to be shown. `all`: without the name of the program.
    pub fn read(all: impl Iterator<Item = OsString>) -> (Self, bool) {
        let mut launch = Self::default();
        let mut is_hidden = false;
        for one in all {
            let after = |what| one.to_str().and_then(|one| one.strip_prefix(what));
            if one == HIDDEN {
                is_hidden = true;
            } else if let Some(open) = after(OPEN) {
                launch.open = Some(open.to_owned());
            } else if let Some(menu) = after(MENU) {
                launch.menu = menu.parse().ok();
            } else {
                let path = std::path::absolute(&one).unwrap_or_else(|_| one.into());
                launch.files.push(path);
            }
        }
        (launch, is_hidden)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_written_after_the_program_is_told_apart() {
        let read = |all: &[&str]| Launch::read(all.iter().map(OsString::from));
        assert_eq!(read(&[]), (Launch::default(), false));
        let (launch, is_hidden) = read(&["--hidden", "--open=/new?a=b", "--file-menu=1", "a.txt"]);
        assert!(is_hidden);
        assert_eq!(launch.open.as_deref(), Some("/new?a=b"));
        assert_eq!(launch.menu, Some(1));
        assert_eq!(launch.files, [std::path::absolute("a.txt").unwrap()]);
    }
}
