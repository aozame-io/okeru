//! Looks for words in the page, as a browser does. `WebView2` has it by itself, with its keys. The other two only find: on a Mac the system
//! has a bar for it, and on Linux one is made here. The page hears the keys first, and an app that looks for something itself keeps them.
#[cfg(windows)]
use wry::WebView;

#[cfg(target_os = "linux")]
#[path = "find/linux.rs"]
mod own;
#[cfg(target_os = "macos")]
#[path = "find/macos.rs"]
mod own;
#[cfg(not(windows))]
pub use own::Finder;
#[cfg(target_os = "linux")]
pub use own::listen;

/// What the person wants.
#[cfg(not(windows))]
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
    use windows_core::Interface;
    use wry::WebViewExtWindows;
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
