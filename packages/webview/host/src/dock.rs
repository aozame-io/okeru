//! Whether the app has its picture in the Dock of a Mac, and a menu at the top of the screen.
use objc2::{class, msg_send, runtime::AnyObject};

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
