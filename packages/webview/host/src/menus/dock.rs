//! The picture of the app in the Dock of a Mac: whether it is there, and its menu.
use std::cell::RefCell;
use std::error::Error;
use std::mem;
use std::ptr::{from_ref, null_mut};

use muda::{ContextMenu as _, Menu, MenuItem};
use objc2::ffi::class_addMethod;
use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
use objc2::{class, msg_send, sel};

use crate::app::about::Shortcut;
use crate::menus::PAGE;

/// `NSApplicationActivationPolicyRegular` and `NSApplicationActivationPolicyAccessory`.
const AS_OTHERS: isize = 0;
const WITHOUT: isize = 1;

/// On the first thread. What is set already is not set again: the Dock would blink.
pub fn show(is_there: bool) {
    let wanted = if is_there { AS_OTHERS } else { WITHOUT };
    // SAFETY: the first gives the one app that there is, the second a number, and the third takes one and says whether it was done.
    unsafe {
        let app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
        let now: isize = msg_send![app, activationPolicy];
        if now != wanted {
            let _: bool = msg_send![app, setActivationPolicy: wanted];
        }
    }
}

/// In front of the other apps: the menu of the Dock leaves the app where it was.
pub fn come_forward() {
    // SAFETY: it takes a yes or no, and gives nothing. Every event comes on the first thread.
    unsafe {
        let app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
        let () = msg_send![app, activateIgnoringOtherApps: true];
    }
}

thread_local! {
    /// On the first thread, where the Mac asks for it. It is there for as long as the app runs.
    static MENU: RefCell<Option<Menu>> = const { RefCell::new(None) };
}

type Answer = extern "C-unwind" fn(&AnyObject, Sel, *mut AnyObject) -> *mut AnyObject;

extern "C-unwind" fn menu(_: &AnyObject, _: Sel, _: *mut AnyObject) -> *mut AnyObject {
    MENU.with(|menu| {
        let menu = menu.borrow();
        menu.as_ref()
            .map_or(null_mut(), |menu| menu.ns_menu().cast())
    })
}

/// The same entries in another language: the Mac asks for the menu each time.
pub fn change(shortcuts: &[Shortcut]) -> Result<(), Box<dyn Error>> {
    let all = Menu::new();
    for Shortcut { name, url, .. } in shortcuts {
        let id = format!("{PAGE}{}", url.as_ref());
        all.append(&MenuItem::with_id(id, name.as_ref(), true, None))?;
    }
    MENU.with(|menu| menu.replace(Some(all)));
    Ok(())
}

/// The entries above those that the Mac has there itself. It shows them only while the app runs.
pub fn set_menu(shortcuts: &[Shortcut]) -> Result<(), Box<dyn Error>> {
    if shortcuts.is_empty() {
        return Ok(());
    }
    change(shortcuts)?;
    // SAFETY: both give an object or nothing, and take nothing. This is the first thread, as the event loop was made on it.
    let delegate: Option<&AnyObject> = unsafe {
        let app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
        msg_send![app, delegate]
    };
    let delegate = delegate.ok_or("nothing answers for the app")?;
    let class = from_ref::<AnyClass>(delegate.class()).cast_mut();
    // SAFETY: a method is called with what its types say: `@@:@` is an object for the object, the selector and one more object. `quit.rs`
    // sets the delegate anew after this, and the app then sees what it can answer.
    let is_added = unsafe {
        let answer = mem::transmute::<Answer, Imp>(menu);
        class_addMethod(class, sel!(applicationDockMenu:), answer, c"@@:@".as_ptr())
    };
    is_added
        .as_bool()
        .then_some(())
        .ok_or_else(|| "the app has a menu there already".into())
}
