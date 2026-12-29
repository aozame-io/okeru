//! The text in the clipboard. The web views of a Mac and of Linux give it to a page only after a question each time, or not at all;
//! that of Windows gives it to a page that is allowed to have it. On the first thread, as both systems want it.

#[cfg(target_os = "linux")]
fn own() -> gtk::Clipboard {
    gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD)
}
#[cfg(target_os = "linux")]
pub fn read(then: impl FnOnce(String) + 'static) {
    own().request_text(|_, text| then(text.unwrap_or_default().to_owned()));
}
#[cfg(target_os = "linux")]
pub fn write(text: &str) {
    own().set_text(text);
    // What was copied is still there when the app has ended
    own().store();
}

/// What the menus of the other systems do by themselves.
#[cfg(target_os = "linux")]
pub fn edit(view: &wry::WebView, role: crate::menus::Role) {
    use crate::menus::Role;
    use webkit2gtk::WebViewExt;
    use wry::WebViewExtUnix;
    let command = match role {
        Role::Copy => "Copy",
        Role::Cut => "Cut",
        Role::Paste => "Paste",
        Role::Redo => "Redo",
        Role::SelectAll => "SelectAll",
        Role::Undo => "Undo",
        _ => return,
    };
    view.webview().execute_editing_command(command);
}

#[cfg(target_os = "macos")]
use objc2::{class, msg_send, rc::Retained, runtime::AnyObject};
#[cfg(target_os = "macos")]
use objc2_foundation::{NSString, ns_string};

/// `NSPasteboardTypeString`.
#[cfg(target_os = "macos")]
fn kind() -> &'static NSString {
    ns_string!("public.utf8-plain-text")
}
#[cfg(target_os = "macos")]
fn own() -> Retained<AnyObject> {
    // SAFETY: it takes nothing, and always gives the one that all apps share.
    unsafe { msg_send![class!(NSPasteboard), generalPasteboard] }
}
#[cfg(target_os = "macos")]
pub fn read(then: impl FnOnce(String) + 'static) {
    // SAFETY: it takes a text, and gives one or nothing.
    let text: Option<Retained<NSString>> = unsafe { msg_send![&own(), stringForType: kind()] };
    then(text.map_or_default(|text| text.to_string()));
}
#[cfg(target_os = "macos")]
pub fn write(text: &str) {
    let own = own();
    // SAFETY: the first takes nothing and gives a number. The second takes two texts, and says whether it was done.
    unsafe {
        let _: isize = msg_send![&own, clearContents];
        let _: bool = msg_send![&own, setString: &*NSString::from_str(text), forType: kind()];
    }
}
