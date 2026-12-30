//! A question of Windows with words of the app on its buttons. The dialogs of `rfd` have only its own, such as Yes and No, for what this
//! needs is in no program without the manifest that `src/exe.ts` puts in: it is looked for only when it is asked for.
use std::ffi::c_void;
use std::iter::once;
use std::mem::transmute;
use std::ptr::null_mut;

use tao::platform::windows::WindowExtWindows as _;
use tao::window::Window;
use windows::Win32::Foundation::HWND;
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
use windows::Win32::UI::Controls::{
    TASKDIALOG_BUTTON, TASKDIALOGCONFIG, TDF_ALLOW_DIALOG_CANCELLATION, TDF_SIZE_TO_CONTENT,
};
use windows::core::{BOOL, HRESULT, PCWSTR, s, w};

use super::Later;
use crate::names::AppName;

type Ask =
    unsafe extern "system" fn(*const TASKDIALOGCONFIG, *mut i32, *mut i32, *mut BOOL) -> HRESULT;

/// Any numbers but those of the buttons of the system.
const FIRST: i32 = 1000;
const SECOND: i32 = 1001;

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(once(0)).collect()
}

/// Whether the person has chosen the first of two buttons, which Enter presses. Nothing when it was neither, such as with Escape.
pub fn ask(
    window: &Window,
    name: &AppName,
    text: &str,
    buttons: [String; 2],
) -> Later<Option<bool>> {
    let above = window.hwnd();
    let (title, text) = (wide(name.as_ref()), wide(text));
    // One alone would be gone, and the letter after it a key
    let buttons = buttons.map(|button| wide(&button.replace('&', "&&")));
    // It is waited for on a thread of its own, which it holds up
    Box::pin(async move { shown(above, &title, &text, &buttons) })
}

fn shown(above: isize, title: &[u16], text: &[u16], buttons: &[Vec<u16>; 2]) -> Option<bool> {
    let [first, second] = buttons;
    let buttons = [(FIRST, first), (SECOND, second)].map(|(number, word)| TASKDIALOG_BUTTON {
        nButtonID: number,
        pszButtonText: PCWSTR(word.as_ptr()),
    });
    let config = TASKDIALOGCONFIG {
        cbSize: u32::try_from(size_of::<TASKDIALOGCONFIG>()).ok()?,
        hwndParent: HWND(above as *mut c_void),
        dwFlags: TDF_ALLOW_DIALOG_CANCELLATION | TDF_SIZE_TO_CONTENT,
        pszWindowTitle: PCWSTR(title.as_ptr()),
        pszContent: PCWSTR(text.as_ptr()),
        cButtons: 2,
        pButtons: buttons.as_ptr(),
        nDefaultButton: FIRST,
        ..TASKDIALOGCONFIG::default()
    };
    let mut chosen = 0;
    // SAFETY: the function has this type in `commctrl.h`, and all that it is given lives until it is done. The library stays.
    unsafe {
        let library = LoadLibraryW(w!("comctl32.dll")).ok()?;
        let ask = GetProcAddress(library, s!("TaskDialogIndirect"))?;
        let ask = transmute::<unsafe extern "system" fn() -> isize, Ask>(ask);
        ask(&raw const config, &raw mut chosen, null_mut(), null_mut())
            .ok()
            .ok()?;
    }
    match chosen {
        FIRST => Some(true),
        SECOND => Some(false),
        _ => None,
    }
}
