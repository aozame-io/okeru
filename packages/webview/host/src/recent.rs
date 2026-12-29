//! What the person opened last, where the system shows it: by the picture of the app in the taskbar of Windows and in the Dock of a Mac,
//! and among the recent files of a Linux desktop. The system keeps the list, and lets the person clear it or have none.
use std::path::Path;

/// On the first thread. The app is of use without it, so nothing is said when it fails.
#[cfg(target_os = "linux")]
pub fn add(path: &Path) {
    use gtk::prelude::*;
    if let Some(list) = gtk::RecentManager::default() {
        list.add_item(&gtk::gio::File::for_path(path).uri());
    }
}

/// On the first thread. A Mac gives it back as if the person had opened it with the app.
#[cfg(target_os = "macos")]
pub fn add(path: &Path) {
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use objc2_foundation::NSString;
    let Some(path) = path.to_str() else {
        return;
    };
    let path = NSString::from_str(path);
    // SAFETY: the first makes an address of a text, the second gives the one list that there is, and the third puts the address into it.
    unsafe {
        let address: Retained<AnyObject> = msg_send![class!(NSURL), fileURLWithPath: &*path];
        let list: Retained<AnyObject> =
            msg_send![class!(NSDocumentController), sharedDocumentController];
        let () = msg_send![&*list, noteNewRecentDocumentURL: &*address];
    }
}

/// It opens the program with the file once more, and that one tells the one that runs. Windows would take the file itself only when it is of
/// a kind that the app has said it opens, and never a folder.
#[cfg(windows)]
pub fn add(path: &Path) {
    let path = path.to_owned();
    // Windows writes a file for it
    std::thread::spawn(move || on_this_thread(|| add_link(&path)));
}
/// The app is being removed. Windows would keep the names of the files for good.
#[cfg(windows)]
pub fn forget() {
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance};
    use windows::Win32::UI::Shell::{ApplicationDestinations, IApplicationDestinations};
    // SAFETY: the first makes the list of this program, and the second takes nothing.
    on_this_thread(|| unsafe {
        let list: IApplicationDestinations =
            CoCreateInstance(&ApplicationDestinations, None, CLSCTX_INPROC_SERVER)?;
        list.RemoveAllDestinations()
    });
}
#[cfg(windows)]
fn on_this_thread(task: impl FnOnce() -> windows::core::Result<()>) {
    use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize};
    // SAFETY: what is begun here is ended here, on the same thread, after all that the task has made is gone.
    unsafe {
        if CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok() {
            let _ = task();
            CoUninitialize();
        }
    }
}
#[cfg(windows)]
fn add_link(path: &Path) -> windows::core::Result<()> {
    use windows::Win32::Storage::EnhancedStorage::PKEY_Title;
    use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance};
    use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
    use windows::Win32::UI::Shell::{IShellLinkW, SHARD_LINK, SHAddToRecentDocs, ShellLink};
    use windows::core::{HSTRING, Interface};
    let path = path.to_string_lossy();
    let name = path.rsplit('\\').find(|part| !part.is_empty());
    let program = std::env::current_exe().unwrap_or_default();
    // SAFETY: all of these take what they are given here, and every text lives until the call is done.
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        link.SetPath(&HSTRING::from(program.as_os_str()))?;
        link.SetArguments(&HSTRING::from(in_quotes(&path)))?;
        link.SetDescription(&HSTRING::from(&*path))?;
        let about: IPropertyStore = link.cast()?;
        about.SetValue(&PKEY_Title, &PROPVARIANT::from(name.unwrap_or(&path)))?;
        about.Commit()?;
        SHAddToRecentDocs(SHARD_LINK.0.cast_unsigned(), Some(link.as_raw()));
    }
    Ok(())
}
/// As one word. No path has a quotation mark in it, and one that ends with `\`, as `C:\` does, would take the last one for its own.
#[cfg(any(windows, test))]
fn in_quotes(path: &str) -> String {
    let end = if path.ends_with('\\') { "\\" } else { "" };
    format!("\"{path}{end}\"")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_path_is_one_word() {
        assert_eq!(in_quotes(r"C:\a b\c.txt"), r#""C:\a b\c.txt""#);
        assert_eq!(in_quotes(r"C:\"), r#""C:\\""#);
    }
}
