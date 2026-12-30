//! The text in the clipboard. The web views of a Mac and of Linux give it to a page only after a question each time, or not at all;
//! that of Windows gives it to a page that is allowed to have it, but only while that page is in front. On the first thread, as the
//! systems want it.
#[cfg(target_os = "linux")]
use std::ptr;
#[cfg(windows)]
use std::thread;
#[cfg(windows)]
use std::time::Duration;

#[cfg(target_os = "linux")]
use gtk::{ffi, gdk};
#[cfg(target_os = "macos")]
use objc2::rc::Retained;
#[cfg(target_os = "macos")]
use objc2::runtime::AnyObject;
#[cfg(target_os = "macos")]
use objc2::{class, msg_send};
#[cfg(target_os = "macos")]
use objc2_foundation::{NSString, ns_string};
#[cfg(windows)]
use windows_sys::Win32;

#[cfg(target_os = "linux")]
use crate::menus;

#[cfg(target_os = "linux")]
fn own() -> gtk::Clipboard {
    gtk::Clipboard::get(&gdk::SELECTION_CLIPBOARD)
}

#[cfg(target_os = "linux")]
pub fn read(then: impl FnOnce(String) + 'static) {
    own().request_text(|_, text| then(text.unwrap_or_default().to_owned()));
}

#[cfg(target_os = "linux")]
pub fn write(text: &str) -> bool {
    use gtk::glib::translate::ToGlibPtr as _;
    let kinds = [
        "UTF8_STRING",
        "text/plain;charset=utf-8",
        "text/plain",
        "STRING",
        "TEXT",
        "COMPOUND_TEXT",
    ];
    let kinds = kinds.map(|kind| gtk::TargetEntry::new(kind, gtk::TargetFlags::empty(), 0));
    let text = text.to_owned();
    // `set_text` would not say whether it is there
    let is_there = own().set_with_data(&kinds, move |_, wanted, _| {
        wanted.set_text(&text);
    });
    // What was copied is still there when the app has ended
    // SAFETY: the clipboard is there for as long as the desktop. No list stands for all of the kinds.
    unsafe {
        ffi::gtk_clipboard_set_can_store(own().to_glib_none().0, ptr::null(), 0);
    }
    own().store();
    is_there
}

/// What the menus of the other systems do by themselves.
#[cfg(target_os = "linux")]
pub fn edit(view: &wry::WebView, role: menus::Role) {
    use webkit2gtk::WebViewExt as _;
    use wry::WebViewExtUnix as _;

    use crate::menus::Role;
    let command = match role {
        Role::Copy => "Copy",
        Role::Cut => "Cut",
        Role::Paste => "Paste",
        Role::Redo => "Redo",
        Role::SelectAll => "SelectAll",
        Role::Undo => "Undo",
        Role::Close
        | Role::Find
        | Role::Fullscreen
        | Role::Minimize
        | Role::Quit
        | Role::Separator => return,
    };
    view.webview().execute_editing_command(command);
}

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
pub fn write(text: &str) -> bool {
    let own = own();
    // SAFETY: the first takes nothing and gives a number. The second takes two texts, and says whether it was done.
    unsafe {
        let _: isize = msg_send![&own, clearContents];
        msg_send![&own, setString: &*NSString::from_str(text), forType: kind()]
    }
}

/// The window is one of the app: Windows takes nothing from whoever has none.
#[cfg(windows)]
pub fn write(text: &str, window: Win32::Foundation::HWND) -> bool {
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{
        GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalUnlock,
    };
    /// `CF_UNICODETEXT`.
    const TEXT: u32 = 13;
    let letters: Vec<u16> = text.encode_utf16().chain([0]).collect();
    // SAFETY: the memory has room for all letters. It belongs to Windows once that has taken it, and is given back otherwise.
    unsafe {
        // Another app may have it open for a moment
        let is_open = (0..10).any(|_| {
            let is_open = OpenClipboard(window) != 0;
            if !is_open {
                thread::sleep(Duration::from_millis(10));
            }
            is_open
        });
        if !is_open {
            return false;
        }
        let mut is_there = false;
        let is_empty = EmptyClipboard() != 0;
        let memory = GlobalAlloc(GMEM_MOVEABLE, size_of_val(letters.as_slice()));
        let place = GlobalLock(memory).cast::<u16>();
        if is_empty && !place.is_null() {
            place.copy_from_nonoverlapping(letters.as_ptr(), letters.len());
            GlobalUnlock(memory);
            is_there = !SetClipboardData(TEXT, memory).is_null();
        }
        if !is_there {
            GlobalFree(memory);
        }
        CloseClipboard();
        is_there
    }
}
