//! Looks for words in the page, as a browser does. `WebView2` has it by itself, with its keys. The other two only find: on a Mac the system
//! has a bar for it, and on Linux one is made here. The page hears the keys first, and an app that looks for something itself keeps them.

#[cfg(target_os = "linux")]
#[path = "find/linux.rs"]
mod own;
#[cfg(target_os = "macos")]
#[path = "find/macos.rs"]
mod own;

#[cfg(unix)]
pub use own::Finder;
#[cfg(target_os = "linux")]
pub use own::listen;
#[cfg(windows)]
use windows_sys::Win32;
#[cfg(windows)]
use wry::WebView;

/// What the person wants.
#[cfg(unix)]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Find {
    /// To write what to look for.
    Open,
    Next,
    Previous,
}

/// Only for the menu. An old runtime does not have it, and there the keys are the only way.
#[cfg(windows)]
pub fn open(view: &WebView) -> windows_core::Result<()> {
    use webview2_com::FindStartCompletedHandler;
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC, ICoreWebView2_28, ICoreWebView2Environment15,
    };
    use windows_core::Interface as _;
    use wry::WebViewExtWindows as _;
    let web = view.webview().cast::<ICoreWebView2_28>()?;
    let around = view.environment().cast::<ICoreWebView2Environment15>()?;
    let begun = FindStartCompletedHandler::create(Box::new(|said| said));
    // SAFETY: all of it is of the web view, which is there and keeps the handler. This is the first thread, as for all news.
    unsafe {
        view.controller()
            .MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC)?;
        let options = around.CreateFindOptions()?;
        web.Find()?.Start(&options, &begun)
    }
}

/// The bar of `WebView2` is a window of its own. When the person closes it, it is only hidden and keeps the keyboard: nothing that is typed
/// comes to the page until the next click. So the window of the app takes it back, and gives it to its page.
#[cfg(windows)]
pub fn watch(view: &WebView) {
    use std::cell::Cell;
    use std::ptr::null_mut;

    use windows_sys::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent};
    use windows_sys::Win32::UI::WindowsAndMessaging::{EVENT_OBJECT_HIDE, WINEVENT_OUTOFCONTEXT};
    use wry::WebViewExtWindows as _;
    thread_local! {
        /// The process of the web views, which all windows share, and what tells of it.
        static HOOK: Cell<(u32, HWINEVENTHOOK)> = const { Cell::new((0, null_mut())) };
    }
    let mut process = 0;
    // SAFETY: `process` is only written to now.
    if unsafe { view.webview().BrowserProcessId(&raw mut process) }.is_err() {
        return;
    }
    let (before, hook) = HOOK.get();
    if before == process {
        return;
    }
    // SAFETY: `is_hidden` is there for as long as the program, and the loop of events of this thread calls it.
    unsafe {
        if !hook.is_null() {
            UnhookWinEvent(hook);
        }
        let hook = SetWinEventHook(
            EVENT_OBJECT_HIDE,
            EVENT_OBJECT_HIDE,
            null_mut(),
            Some(is_hidden),
            process,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        HOOK.set((process, hook));
    }
}

#[cfg(windows)]
unsafe extern "system" fn is_hidden(
    _: Win32::UI::Accessibility::HWINEVENTHOOK,
    _: u32,
    window: Win32::Foundation::HWND,
    object: i32,
    _: i32,
    _: u32,
    _: u32,
) {
    use windows_sys::Win32::System::Threading::GetCurrentProcessId;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GW_OWNER, GetForegroundWindow, GetWindow, GetWindowThreadProcessId, IsWindowVisible,
        OBJID_WINDOW, SetForegroundWindow,
    };
    // SAFETY: a window that has gone by now has no owner, and `of` is only written to now.
    unsafe {
        if object != OBJID_WINDOW || window != GetForegroundWindow() || IsWindowVisible(window) != 0
        {
            return;
        }
        let owner = GetWindow(window, GW_OWNER);
        let mut of = 0;
        GetWindowThreadProcessId(owner, &raw mut of);
        if of == GetCurrentProcessId() {
            SetForegroundWindow(owner);
        }
    }
}
