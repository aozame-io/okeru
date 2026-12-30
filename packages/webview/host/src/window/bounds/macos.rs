use std::cell::RefCell;
use std::ptr::{NonNull, null};
use std::rc::Rc;

use block2::RcBlock;
use dispatch2::DispatchQueue;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{class, msg_send};
use objc2_foundation::ns_string;
use tao::platform::macos::WindowExtMacOS as _;
use tao::window::Window;

struct Native(Retained<AnyObject>);
// SAFETY: it only goes from the first thread to the first thread, through the queue of that one.
unsafe impl Send for Native {}
impl Native {
    fn make(&self, is_large: bool) {
        // SAFETY: the first gives a yes or no, and the second takes the one who asks, or nothing. This is the first thread.
        unsafe {
            let is_so: bool = msg_send![&*self.0, isZoomed];
            if is_so != is_large {
                let () = msg_send![&*self.0, zoom: null::<AnyObject>()];
            }
        }
    }
}

/// Makes the window as large as it should be, once it does not fill the whole screen any more.
pub fn once_left(window: &Window, is_large: bool) {
    let native: *mut AnyObject = window.ns_window().cast();
    let held: Rc<RefCell<Option<Retained<AnyObject>>>> = Rc::default();
    let own = Rc::clone(&held);
    let block = RcBlock::new(move |news: NonNull<AnyObject>| {
        // SAFETY: the notification is there while this runs, and its object is the window that it is about.
        let native: Option<Retained<AnyObject>> = unsafe { msg_send![news.as_ref(), object] };
        if let Some(native) = native.map(Native) {
            // tao hears of it too, and puts into the queue to go back to how large the window was. `zoom:` only changes from one to the
            // other, so this has to come after that, whoever hears of it first
            let first = DispatchQueue::main();
            first.exec_async(move || first.exec_async(move || native.make(is_large)));
        }
        if let Some(own) = own.take() {
            // SAFETY: it is what the center has given for this block, and is taken away once.
            unsafe {
                let center: Retained<AnyObject> =
                    msg_send![class!(NSNotificationCenter), defaultCenter];
                let () = msg_send![&*center, removeObserver: &*own];
            }
        }
    });
    // SAFETY: the window is one of ours, and lives while this runs. The center keeps the block, and gives what it is taken away by.
    let observer: Retained<AnyObject> = unsafe {
        let center: Retained<AnyObject> = msg_send![class!(NSNotificationCenter), defaultCenter];
        msg_send![&*center, addObserverForName: ns_string!("NSWindowDidExitFullScreenNotification"), object: native, queue: null::<AnyObject>(), usingBlock: &*block]
    };
    held.replace(Some(observer));
}
