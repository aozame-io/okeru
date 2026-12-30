use std::ffi::c_void;
use std::io::Result;
use std::path::Path;
use std::ptr::null_mut;

use windows_sys::Win32::Foundation::{CloseHandle, HWND, LPARAM};
use windows_sys::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows_sys::Win32::Storage::FileSystem::{
    GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW,
};
use windows_sys::Win32::System::Threading::{
    OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
    QueryFullProcessImageNameW,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumChildWindows, EnumWindows, GW_OWNER, GWL_EXSTYLE, GetForegroundWindow, GetShellWindow,
    GetWindow, GetWindowLongPtrW, GetWindowTextLengthW, GetWindowThreadProcessId,
    IsWindowVisible, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
};
use windows_sys::core::BOOL;

use super::App;

/// Has the windows of the apps from the store.
const FRAME: &str = "ApplicationFrameHost.exe";

#[expect(clippy::unnecessary_wraps, reason = "the other systems can fail")]
pub fn all() -> Result<Vec<App>> {
    let mut windows: Vec<HWND> = vec![];
    // SAFETY: `add` is called only until this comes back, and gets the list
    unsafe { EnumWindows(Some(add), (&raw mut windows) as LPARAM) };
    // SAFETY: these two take nothing
    let (front, desktop) = unsafe { (GetForegroundWindow(), GetShellWindow()) };
    let shown = windows.into_iter().filter(|window| *window != desktop);
    Ok(shown
        .filter(|window| is_shown(*window))
        .filter_map(|window| {
            let path = program(window)?;
            let file = Path::new(&path);
            Some(App {
                id: file.file_name()?.to_str()?.to_owned(),
                name: described(&path)
                    .or_else(|| Some(file.file_stem()?.to_str()?.to_owned()))?,
                is_front: Some(window == front),
            })
        })
        .collect())
}
/// # Safety `list` is a list of windows that nobody else uses now.
unsafe extern "system" fn add(window: HWND, list: LPARAM) -> BOOL {
    let list = list as *mut Vec<HWND>;
    // SAFETY: it is given so
    unsafe { (*list).push(window) };
    1
}
/// As the taskbar chooses them.
fn is_shown(window: HWND) -> bool {
    // An app of the store that sleeps has a window that is there and is not drawn
    let mut cloaked: u32 = 0;
    // SAFETY: a window that is gone has no text and is not visible, and there is room for the number
    unsafe {
        DwmGetWindowAttribute(
            window,
            DWMWA_CLOAKED.cast_unsigned(),
            (&raw mut cloaked).cast(),
            4,
        );
        let kind = GetWindowLongPtrW(window, GWL_EXSTYLE);
        let has = |one: u32| kind & isize::try_from(one).unwrap_or_default() != 0;
        let is_own = GetWindow(window, GW_OWNER).is_null() && !has(WS_EX_TOOLWINDOW);
        IsWindowVisible(window) != 0
            && cloaked == 0
            && GetWindowTextLengthW(window) > 0
            && (is_own || has(WS_EX_APPWINDOW))
    }
}
fn program(window: HWND) -> Option<String> {
    let path = program_of(process(window))?;
    if !path.ends_with(FRAME) {
        return Some(path);
    }
    let mut inside: Vec<HWND> = vec![];
    // SAFETY: as in `all`
    unsafe { EnumChildWindows(window, Some(add), (&raw mut inside) as LPARAM) };
    let mut inside = inside.into_iter().map(process).filter_map(program_of);
    inside.find(|path| !path.ends_with(FRAME))
}
fn process(window: HWND) -> u32 {
    let mut process = 0;
    // SAFETY: there is room for the number, which stays 0 when the window is gone
    unsafe { GetWindowThreadProcessId(window, &raw mut process) };
    process
}
/// Nothing for what Windows does not let anyone look at.
fn program_of(process: u32) -> Option<String> {
    let mut path = vec![0; 32_768];
    let mut length = 32_768;
    // SAFETY: `length` says how much room there is, and the process is let go of
    let is_known = unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, process);
        if process.is_null() {
            return None;
        }
        let is_known = QueryFullProcessImageNameW(
            process,
            PROCESS_NAME_WIN32,
            path.as_mut_ptr(),
            &raw mut length,
        );
        CloseHandle(process);
        is_known != 0
    };
    let path = path.get(..length as usize)?;
    is_known.then(|| String::from_utf16_lossy(path))
}

/// What the maker wrote into the program: `Google Chrome` for `chrome.exe`. The Task Manager shows the same.
fn described(path: &str) -> Option<String> {
    let path: Vec<u16> = path.encode_utf16().chain([0]).collect();
    // SAFETY: there is a path that ends
    let size = unsafe { GetFileVersionInfoSizeW(path.as_ptr(), null_mut()) };
    // Of numbers with 4 bytes, as it wants to lie
    let mut about = vec![0_u32; (size as usize).div_ceil(4)];
    if size == 0 {
        return None;
    }
    // SAFETY: there is as much room as `size` says
    let is_read =
        unsafe { GetFileVersionInfoW(path.as_ptr(), 0, size, about.as_mut_ptr().cast()) };
    if is_read == 0 {
        return None;
    }
    let languages = value(&about, r"\VarFileInfo\Translation")?;
    // SAFETY: `value` gives what lies in `about`, and how many bytes there are
    let languages =
        unsafe { std::slice::from_raw_parts(languages.0.cast::<[u16; 2]>(), languages.1 / 4) };
    languages.iter().find_map(|[language, letters]| {
        let name = format!(r"\StringFileInfo\{language:04x}{letters:04x}\FileDescription");
        let (text, length) = value(&about, &name)?;
        // SAFETY: as above. For a text it says how many letters there are
        let text = unsafe { std::slice::from_raw_parts(text.cast::<u16>(), length) };
        let text = String::from_utf16_lossy(text);
        let text = text.trim_end_matches('\0').trim();
        (!text.is_empty()).then(|| text.to_owned())
    })
}
fn value(about: &[u32], name: &str) -> Option<(*const c_void, usize)> {
    let name: Vec<u16> = name.encode_utf16().chain([0]).collect();
    let (mut at, mut length) = (null_mut(), 0);
    // SAFETY: `about` was filled by `GetFileVersionInfoW`, and the name ends
    let is_there = unsafe {
        VerQueryValueW(
            about.as_ptr().cast(),
            name.as_ptr(),
            &raw mut at,
            &raw mut length,
        )
    };
    (is_there != 0 && !at.is_null()).then_some((at.cast_const(), length as usize))
}
