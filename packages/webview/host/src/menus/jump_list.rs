//! What Windows shows when the picture of the app in the taskbar, or in the start menu, is clicked with the other button: the files that
//! were opened last, and the entries of the app. Windows keeps it while the app does not run. Each opens the program once more, and that one
//! tells the one that runs.
//!
//! Windows has a list of recent files of its own for each app. It takes only kinds of files that the app is registered for, and no folders.
//! What it is given in another way it leaves out, without a word (tried on Windows Server 2025). So the app keeps its own, as others do.
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use windows::Win32::Storage::EnhancedStorage::PKEY_Title;
use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx,
    CoUninitialize,
};
use windows::Win32::UI::Shell::Common::{IObjectArray, IObjectCollection};
use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
use windows::Win32::UI::Shell::{
    DestinationList, EnumerableObjectCollection, ICustomDestinationList, IShellLinkW, ShellLink,
};
use windows::core::{HSTRING, Interface, PCWSTR, Result};

use crate::app::about::Shortcut;
use crate::app::launch::OPEN;
use crate::app::store;
use crate::files::write_beside;
use crate::window::system;

/// In the folder where the app stores things. The newest is the first.
const KEPT: &str = "recent.json";
const MOST: usize = 10;
/// As long as a path of Windows may be.
const LONGEST: usize = 32_767;

/// The entries take the place of those that an older version of the app had, and `opened` comes before what was opened earlier. The app is of
/// use without them, so nothing is said when this fails, and it does not hold up the window.
pub fn set(shortcuts: Vec<Shortcut>, folder: PathBuf, opened: Vec<PathBuf>) {
    // Two files may be opened one right after the other, and the list is written as a whole
    static ONE: Mutex<()> = Mutex::new(());
    std::thread::spawn(move || {
        let _one = ONE.lock().unwrap_or_else(PoisonError::into_inner);
        let file = folder.join(KEPT);
        let mut recent = with(read(&file), opened);
        if store::is_from() {
            let _ = write_in_store(&shortcuts, &mut recent);
        } else {
            on_this_thread(|| write(&shortcuts, &mut recent));
        }
        if let Ok(text) = serde_json::to_vec(&recent) {
            let _ = write_beside(&file, &text);
        }
    });
}
/// The app is being removed. Windows would keep the list for good.
pub fn forget(folder: Option<PathBuf>) {
    on_this_thread(|| write(&[], &mut vec![]));
    if let Some(folder) = folder {
        let _ = std::fs::remove_file(folder.join(KEPT));
    }
}
fn read(file: &Path) -> Vec<PathBuf> {
    let text = std::fs::read(file).unwrap_or_default();
    let all: Vec<PathBuf> = serde_json::from_slice(&text).unwrap_or_default();
    let is_one = |path: &PathBuf| path.is_absolute() && path.as_os_str().len() <= LONGEST;
    all.into_iter().filter(is_one).take(MOST).collect()
}
fn with(before: Vec<PathBuf>, opened: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut all: Vec<PathBuf> = vec![];
    for path in opened.into_iter().chain(before) {
        if all.len() < MOST && !all.contains(&path) {
            all.push(path);
        }
    }
    all
}
fn on_this_thread(task: impl FnOnce() -> Result<()>) {
    // SAFETY: what is begun here is ended here, on the same thread, after all that the task has made is gone.
    unsafe {
        if CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok() {
            let _ = task();
            CoUninitialize();
        }
    }
}

/// As one word. No path has a quotation mark in it, and one that ends with `\`, as `C:\` does, would take the last one for its own.
fn in_quotes(path: &Path) -> String {
    let path = path.to_string_lossy();
    let end = if path.ends_with('\\') { "\\" } else { "" };
    format!("\"{path}{end}\"")
}
const fn heading(language: &str) -> &'static str {
    match language.as_bytes() {
        [b'j', b'a', ..] => "最近使った項目",
        [b'z', b'h', ..] => "最近使用的项目",
        _ => "Recent",
    }
}

/// Opens the program with `words`.
fn link(name: &str, words: &str) -> Result<IShellLinkW> {
    let program = std::env::current_exe().unwrap_or_default();
    let program = HSTRING::from(program.as_os_str());
    // SAFETY: all of these take what they are given here, and every text lives until the call is done.
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        link.SetPath(&program)?;
        link.SetArguments(&HSTRING::from(words))?;
        link.SetIconLocation(&program, 0)?;
        let about: IPropertyStore = link.cast()?;
        about.SetValue(&PKEY_Title, &PROPVARIANT::from(name))?;
        about.Commit()?;
        Ok(link)
    }
}
fn together(links: impl IntoIterator<Item = Result<IShellLinkW>>) -> Result<IObjectArray> {
    // SAFETY: each link is there for as long as the list has it, for the list holds it.
    unsafe {
        let all: IObjectCollection =
            CoCreateInstance(&EnumerableObjectCollection, None, CLSCTX_INPROC_SERVER)?;
        for link in links {
            all.AddObject(&link?)?;
        }
        all.cast()
    }
}
/// The words of each link that the person has taken out of the list since it was written. Windows takes no list that has one of them again.
fn words_of(removed: &IObjectArray) -> Vec<String> {
    // SAFETY: the number is one that the list has, and the room is as long as the call is told.
    unsafe {
        let all = 0..removed.GetCount().unwrap_or_default();
        let links = all.filter_map(|at| removed.GetAt::<IShellLinkW>(at).ok());
        let words = links.filter_map(|link| {
            let mut room = vec![0; LONGEST + 4];
            link.GetArguments(&mut room).ok()?;
            let end = room.iter().position(|one| *one == 0)?;
            Some(String::from_utf16_lossy(room.get(..end)?))
        });
        words.collect()
    }
}

fn name_of(path: &Path) -> String {
    let name = path.file_name().unwrap_or(path.as_os_str());
    name.to_string_lossy().into_owned()
}
fn write_in_store(shortcuts: &[Shortcut], recent: &mut Vec<PathBuf>) -> Result<()> {
    let files: Vec<_> = recent
        .iter()
        .map(|path| (in_quotes(path), name_of(path)))
        .collect();
    let removed = store::write_list(shortcuts, &files, heading(&system::language()))?;
    recent.retain(|path| !removed.contains(&in_quotes(path)));
    Ok(())
}
fn write(shortcuts: &[Shortcut], recent: &mut Vec<PathBuf>) -> Result<()> {
    // SAFETY: all of these take what they are given here, and every text lives until the call is done.
    unsafe {
        let list: ICustomDestinationList =
            CoCreateInstance(&DestinationList, None, CLSCTX_INPROC_SERVER)?;
        if shortcuts.is_empty() && recent.is_empty() {
            return list.DeleteList(PCWSTR::null());
        }
        let mut most = 0;
        let removed: IObjectArray = list.BeginList(&raw mut most)?;
        let removed = words_of(&removed);
        recent.retain(|path| !removed.contains(&in_quotes(path)));
        if !recent.is_empty() {
            let files = together(
                recent
                    .iter()
                    .map(|path| link(&name_of(path), &in_quotes(path))),
            )?;
            // It refuses when the person has turned off in the settings that Windows shows what was opened. The entries stay
            let heading = HSTRING::from(heading(&system::language()));
            let _ = list.AppendCategory(&heading, &files);
        }
        if !shortcuts.is_empty() {
            // The address has no spaces and no quotes: `src/model/names.ts` lets none in
            let entries = shortcuts.iter();
            let entries =
                entries.map(|one| link(one.name.as_ref(), &format!("{OPEN}{}", one.url.as_ref())));
            list.AddUserTasks(&together(entries)?)?;
        }
        list.CommitList()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_path_is_one_word() {
        assert_eq!(in_quotes(Path::new(r"C:\a b\c.txt")), r#""C:\a b\c.txt""#);
        assert_eq!(in_quotes(Path::new(r"C:\")), r#""C:\\""#);
    }

    #[test]
    fn what_is_opened_comes_first_and_only_once() {
        let paths = |names: &[&str]| names.iter().map(PathBuf::from).collect::<Vec<_>>();
        let before = paths(&["a", "b", "c"]);
        assert_eq!(
            with(before, paths(&["c", "d"])),
            paths(&["c", "d", "a", "b"])
        );
        let many = (0..30).map(|at| PathBuf::from(at.to_string())).collect();
        assert_eq!(with(many, paths(&["a"])).len(), MOST);
    }
}
