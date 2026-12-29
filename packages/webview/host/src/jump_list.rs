//! What Windows shows when the picture of the app in the taskbar, or in the start menu, is clicked with the other button. Windows keeps it
//! while the app does not run. Each entry opens the program once more, and that one tells the one that runs.
use crate::about::Shortcut;
use crate::launch::OPEN;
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

/// The entries take the place of those that an older version of the app had. The app is of use without them, so nothing is said when this
/// fails, and it does not hold up the window.
pub fn set(shortcuts: Vec<Shortcut>) {
    std::thread::spawn(move || on_this_thread(|| write(&shortcuts)));
}
/// The app is being removed. Windows would keep the list for good.
pub fn forget() {
    on_this_thread(|| write(&[]));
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

fn write(shortcuts: &[Shortcut]) -> Result<()> {
    // SAFETY: all of these take what they are given here, and every text lives until the call is done.
    unsafe {
        let list: ICustomDestinationList =
            CoCreateInstance(&DestinationList, None, CLSCTX_INPROC_SERVER)?;
        if shortcuts.is_empty() {
            return list.DeleteList(PCWSTR::null());
        }
        let program = std::env::current_exe().unwrap_or_default();
        let program = HSTRING::from(program.as_os_str());
        let entries: IObjectCollection =
            CoCreateInstance(&EnumerableObjectCollection, None, CLSCTX_INPROC_SERVER)?;
        for Shortcut { name, url } in shortcuts {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
            link.SetPath(&program)?;
            // It has no spaces and no quotes: `src/model/names.ts` lets none in
            link.SetArguments(&HSTRING::from(format!("{OPEN}{}", url.as_ref())))?;
            link.SetIconLocation(&program, 0)?;
            let about: IPropertyStore = link.cast()?;
            about.SetValue(&PKEY_Title, &PROPVARIANT::from(name.as_ref()))?;
            about.Commit()?;
            entries.AddObject(&link)?;
        }
        let mut most = 0;
        let _: IObjectArray = list.BeginList(&raw mut most)?;
        list.AddUserTasks(&entries.cast::<IObjectArray>()?)?;
        list.CommitList()
    }
}
