//! Windows asks nobody, but throws away what is pressed for an app that runs as administrator, without a word. So that is looked at first.
use std::cell::RefCell;
use std::ffi::c_void;
use std::mem::zeroed;
use std::process;
use std::ptr::null_mut;

use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, HWND};
use windows_sys::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows_sys::Win32::Security::{
    GetSidSubAuthority, GetSidSubAuthorityCount, GetTokenInformation, TOKEN_MANDATORY_LABEL,
    TOKEN_QUERY, TokenIntegrityLevel,
};
use windows_sys::Win32::System::Threading::{
    GetCurrentProcess, OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows_sys::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, SendInput,
    VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT, VK_V,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EVENT_SYSTEM_FOREGROUND, GWL_EXSTYLE, GetForegroundWindow, GetWindowLongW,
    GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow,
    WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS, WS_EX_TOOLWINDOW,
};

use super::Front;

thread_local! {
    /// What was in front, the last one last. Windows also tells of what is there only while the person changes from one app to another.
    static SEEN: RefCell<Vec<HWND>> = const { RefCell::new(vec![]) };
}

const REMEMBERED: usize = 16;

fn see(window: HWND) {
    SEEN.with_borrow_mut(|seen| {
        seen.retain(|one| *one != window);
        seen.push(window);
        if seen.len() > REMEMBERED {
            seen.remove(0);
        }
    });
}

unsafe extern "system" fn hear(
    _: HWINEVENTHOOK,
    _: u32,
    window: HWND,
    _: i32,
    _: i32,
    _: u32,
    _: u32,
) {
    see(window);
}

fn process(window: HWND) -> u32 {
    let mut process = 0;
    // SAFETY: a window that is gone is no error, and leaves the number as it is.
    unsafe { GetWindowThreadProcessId(window, &raw mut process) };
    process
}

/// One that the person sees, and not the taskbar, the desktop or what is hidden on another one.
fn is_of_app(window: HWND) -> bool {
    let mut cloaked = 0_u32;
    // SAFETY: none of them minds a window that is gone, and the last writes as many bytes as it is told.
    unsafe {
        DwmGetWindowAttribute(
            window,
            DWMWA_CLOAKED.cast_unsigned(),
            (&raw mut cloaked).cast(),
            4,
        );
        let style = GetWindowLongW(window, GWL_EXSTYLE).cast_unsigned();
        IsWindowVisible(window) != 0
            && IsIconic(window) == 0
            && cloaked == 0
            && style & WS_EX_TOOLWINDOW == 0
            && process(window) != process::id()
    }
}

/// How much a process may do. Nothing when it does not let itself be asked, as one that may do more.
fn level(process: HANDLE) -> Option<u32> {
    let mut token: HANDLE = null_mut();
    // For the label and the id behind it, which are not larger
    let mut room = [0_usize; 16];
    let mut length = 0;
    // SAFETY: the room is as large as it is said to be, and as even as the label wants it. The id lies in it.
    unsafe {
        if OpenProcessToken(process, TOKEN_QUERY, &raw mut token) == 0 {
            return None;
        }
        let size = u32::try_from(size_of_val(&room)).unwrap_or(0);
        let place = room.as_mut_ptr().cast::<c_void>();
        let is_read =
            GetTokenInformation(token, TokenIntegrityLevel, place, size, &raw mut length) != 0;
        CloseHandle(token);
        if !is_read {
            return None;
        }
        let id = (*place.cast::<TOKEN_MANDATORY_LABEL>()).Label.Sid;
        let last = u32::from(*GetSidSubAuthorityCount(id)).checked_sub(1)?;
        Some(*GetSidSubAuthority(id, last))
    }
}

fn takes_keys(window: HWND) -> bool {
    // SAFETY: what is opened here is closed here.
    unsafe {
        let own = level(GetCurrentProcess());
        let other = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, process(window));
        if other.is_null() {
            return false;
        }
        let theirs = level(other);
        CloseHandle(other);
        theirs.is_some() && theirs <= own
    }
}

fn is_held(key: u16) -> bool {
    // SAFETY: it takes any number. The highest bit says that the key is down.
    unsafe { GetAsyncKeyState(key.into()) < 0 }
}

pub type Target = HWND;

pub struct Others {
    hook: HWINEVENTHOOK,
}

impl Others {
    /// Looks from now on which app is in front. On the first thread, which hears what Windows tells.
    pub fn new() -> Option<Self> {
        // SAFETY: the function stays for as long as the program. It is called on this thread, while that waits for news.
        let hook = unsafe {
            see(GetForegroundWindow());
            SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_FOREGROUND,
                null_mut(),
                Some(hear),
                0,
                0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
            )
        };
        (!hook.is_null()).then_some(Self { hook })
    }

    #[expect(clippy::unused_self, reason = "the other systems have to look")]
    fn last(&self) -> Option<HWND> {
        SEEN.with_borrow(|seen| seen.iter().rev().copied().find(|window| is_of_app(*window)))
    }

    #[expect(clippy::unused_self, reason = "the other systems have to look")]
    pub fn may(&self) -> bool {
        true
    }

    #[expect(clippy::unused_self, reason = "the others are asked in the same way")]
    pub fn ask(&self) -> bool {
        true
    }

    /// The one that it goes to, if there is one and keys are allowed there.
    pub fn go(&self) -> Option<Target> {
        let window = self.last().filter(|window| takes_keys(*window))?;
        // SAFETY: both take any window. An app that is in front may put another one there.
        let goes = unsafe { GetForegroundWindow() == window || SetForegroundWindow(window) != 0 };
        goes.then_some(window)
    }

    /// The keys by which the person chose it would become a part of what is pressed.
    #[expect(clippy::unused_self, reason = "the other systems have to look")]
    pub fn front(&self, target: Target) -> Front {
        // SAFETY: it takes nothing.
        let window = unsafe { GetForegroundWindow() };
        if window != target {
            return if is_of_app(window) {
                Front::Other
            } else {
                Front::Neither
            };
        }
        let keys = [VK_SHIFT, VK_CONTROL, VK_MENU, VK_LWIN, VK_RWIN];
        if keys.iter().any(|key| is_held(*key)) {
            Front::Neither
        } else {
            Front::Target
        }
    }

    #[expect(clippy::unused_self, reason = "Linux has to know where")]
    pub fn press(&self) -> bool {
        let key = |key, how| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: key,
                    dwFlags: how,
                    // SAFETY: zeros are right for the rest of it.
                    ..unsafe { zeroed() }
                },
            },
        };
        let all = [
            key(VK_CONTROL, 0),
            key(VK_V, 0),
            key(VK_V, KEYEVENTF_KEYUP),
            key(VK_CONTROL, KEYEVENTF_KEYUP),
        ];
        let size = i32::try_from(size_of::<INPUT>()).unwrap_or(0);
        // SAFETY: there are four, of this size.
        unsafe { SendInput(4, all.as_ptr(), size) == 4 }
    }
}

impl Drop for Others {
    fn drop(&mut self) {
        // SAFETY: it is the one that was made, on the same thread.
        unsafe { UnhookWinEvent(self.hook) };
    }
}
