//! A question of a Mac with words of the app on its buttons. `rfd` leaves the keys of the buttons to the system, which gives Escape only
//! to one that is called `Cancel`: in most languages the key would do nothing.
use std::future;
use std::sync::mpsc;

use block2::RcBlock;
use objc2::MainThreadMarker;
use objc2_app_kit::{
    NSAlert, NSAlertFirstButtonReturn, NSAlertSecondButtonReturn, NSModalResponse, NSWindow,
};
use objc2_foundation::NSString;
use tao::platform::macos::WindowExtMacOS as _;
use tao::window::Window;

use super::Later;
use crate::names::AppName;

/// Whether the person has chosen the first of two buttons, which Enter presses. Escape does nothing, for the second one does something.
pub fn ask(
    window: &Window,
    name: &AppName,
    text: &str,
    buttons: [String; 2],
) -> Later<Option<bool>> {
    shown(window, name, text, buttons, None)
}

/// The same when the second button leaves all as it is, so Escape presses it.
pub(super) fn ask_or_cancel(
    window: &Window,
    name: &AppName,
    text: &str,
    buttons: [String; 2],
) -> Later<Option<bool>> {
    shown(window, name, text, buttons, Some("\u{1b}"))
}

fn shown(
    window: &Window,
    name: &AppName,
    text: &str,
    [first, second]: [String; 2],
    key: Option<&str>,
) -> Later<Option<bool>> {
    let Some(thread) = MainThreadMarker::new() else {
        return Box::pin(future::ready(None));
    };
    // SAFETY: `tao` gives its own window, which is there for as long as `window`
    let Some(above) = (unsafe { window.ns_window().cast::<NSWindow>().as_ref() }) else {
        return Box::pin(future::ready(None));
    };
    let alert = NSAlert::new(thread);
    alert.setMessageText(&NSString::from_str(name.as_ref()));
    alert.setInformativeText(&NSString::from_str(text));
    alert.addButtonWithTitle(&NSString::from_str(&first));
    let other = alert.addButtonWithTitle(&NSString::from_str(&second));
    if let Some(key) = key {
        other.setKeyEquivalent(&NSString::from_str(key));
    }
    let (give, take) = mpsc::channel();
    let done = RcBlock::new(move |said: NSModalResponse| {
        let is_first = said == NSAlertFirstButtonReturn;
        let is_one = is_first || said == NSAlertSecondButtonReturn;
        let _ = give.send(is_one.then_some(is_first));
    });
    alert.beginSheetModalForWindow_completionHandler(above, Some(&done));
    // It is waited for on a thread of its own
    Box::pin(async move { take.recv().ok().flatten() })
}
