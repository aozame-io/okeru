//! `single.rs` for Windows: an app that is opened again tells the one that runs. Otherwise one whose window is hidden would run twice.
//! They find each other by a window that nobody sees. Windows keeps it apart from those of other people, and of programs with more rights.
use crate::launch::Launch;
use crate::names::AppId;
use std::ffi::{OsStr, c_void};
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::ptr::{null, null_mut};
use std::sync::{Mutex, OnceLock, PoisonError};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::System::DataExchange::COPYDATASTRUCT;
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    AllowSetForegroundWindow, CreateWindowExW, DefWindowProcW, DispatchMessageW, FindWindowExW,
    GetMessageW, GetWindowThreadProcessId, HWND_MESSAGE, MSG, RegisterClassW, SMTO_ABORTIFHUNG,
    SendMessageTimeoutW, WM_COPYDATA, WNDCLASSW,
};

type Open = Box<dyn Fn(Launch) -> bool + Send>;
static OPEN: OnceLock<Mutex<Open>> = OnceLock::new();
/// Says that the text is one of ours, and of this form.
const MARK: usize = 0x6F6B_6501;
const MOST: u32 = 1 << 20;
const PATIENCE: u32 = 5000;

fn wide(text: &OsStr) -> Vec<u16> {
    text.encode_wide().chain([0]).collect()
}
fn class() -> Vec<u16> {
    wide(OsStr::new("okeru-webview-single"))
}

/// What the window is called: where the app stores things, for two apps that share it are one.
pub fn place(_: &AppId, folder: &Path) -> PathBuf {
    folder.to_owned()
}
/// Whether the one that runs has taken it.
pub fn hand_over(place: &Path, launch: &Launch) -> bool {
    let Ok(text) = serde_json::to_vec(launch) else {
        return false;
    };
    let Ok(length) = u32::try_from(text.len()) else {
        return false;
    };
    let said = COPYDATASTRUCT {
        dwData: MARK,
        cbData: length,
        lpData: text.as_ptr().cast_mut().cast(),
    };
    let mut answer = 0;
    // SAFETY: the texts end with a zero, and all that is pointed to lives until the answer is there. Windows copies the text over.
    unsafe {
        let window = FindWindowExW(
            HWND_MESSAGE,
            null_mut(),
            class().as_ptr(),
            wide(place.as_os_str()).as_ptr(),
        );
        if window.is_null() {
            return false;
        }
        let mut process = 0;
        GetWindowThreadProcessId(window, &raw mut process);
        // Only whoever was opened by the person may bring a window to the front, and can hand that on
        AllowSetForegroundWindow(process);
        SendMessageTimeoutW(
            window,
            WM_COPYDATA,
            0,
            (&raw const said) as LPARAM,
            SMTO_ABORTIFHUNG,
            PATIENCE,
            &raw mut answer,
        );
    }
    answer == 1
}

/// `open` says whether it could be told. Without a place to listen at, the app still opens.
pub fn listen(place: &Path, open: impl Fn(Launch) -> bool + Send + 'static) {
    if OPEN.set(Mutex::new(Box::new(open))).is_err() {
        return;
    }
    let name = wide(place.as_os_str());
    std::thread::spawn(move || {
        let class = class();
        // SAFETY: the texts end with a zero and outlive the calls, and `heard` has the form that Windows calls. The window belongs to this
        // thread, which gives its messages to it for as long as the app runs.
        unsafe {
            let program = GetModuleHandleW(null());
            let kind = WNDCLASSW {
                lpfnWndProc: Some(heard),
                hInstance: program,
                lpszClassName: class.as_ptr(),
                ..std::mem::zeroed()
            };
            RegisterClassW(&raw const kind);
            let window = CreateWindowExW(
                0,
                class.as_ptr(),
                name.as_ptr(),
                0,
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                null_mut(),
                program,
                null::<c_void>(),
            );
            if window.is_null() {
                return;
            }
            let mut message: MSG = std::mem::zeroed();
            while GetMessageW(&raw mut message, null_mut(), 0, 0) > 0 {
                DispatchMessageW(&raw const message);
            }
        }
    });
}
unsafe extern "system" fn heard(window: HWND, what: u32, one: WPARAM, two: LPARAM) -> LRESULT {
    if what != WM_COPYDATA {
        // SAFETY: it is given what Windows gave.
        return unsafe { DefWindowProcW(window, what, one, two) };
    }
    // SAFETY: with this message Windows gives one of these, which it has copied into this program, or nothing.
    let said = unsafe { (two as *const COPYDATASTRUCT).as_ref() };
    let said =
        said.filter(|said| said.dwData == MARK && said.cbData <= MOST && !said.lpData.is_null());
    let Some(said) = said else {
        return 0;
    };
    // SAFETY: the text has this length, and is there until this function ends.
    let text =
        unsafe { std::slice::from_raw_parts(said.lpData.cast::<u8>(), said.cbData as usize) };
    let is_told = serde_json::from_slice(text).is_ok_and(|paths| {
        OPEN.get()
            .is_some_and(|open| open.lock().unwrap_or_else(PoisonError::into_inner)(paths))
    });
    LRESULT::from(is_told)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::Duration;

    #[test]
    fn the_one_that_runs_is_given_the_files() {
        let id = AppId::try_from(String::from("io.example.app")).unwrap();
        let folder = std::env::temp_dir().join(format!("okeru-webview-{}", std::process::id()));
        let place = place(&id, &folder);
        let paths = Launch {
            open: Some(String::from("/new")),
            menu: Some(1),
            files: vec![PathBuf::from(r"C:\a\メモ.txt")],
        };
        assert!(!hand_over(&place, &paths));
        let (tell, told) = mpsc::channel();
        listen(&place, move |paths| tell.send(paths).is_ok());
        let is_taken = (0..50).any(|_| {
            std::thread::sleep(Duration::from_millis(100));
            hand_over(&place, &paths)
        });
        assert!(is_taken);
        assert_eq!(told.recv().unwrap(), paths);
        assert!(!hand_over(&folder.join("other"), &paths));
        drop(told);
        assert!(!hand_over(&place, &paths));
    }
}
