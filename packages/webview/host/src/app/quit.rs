//! "Quit" in the menu of the Dock, and logging out: a Mac then asks the app whether it may end, and tao has no answer to that, so the
//! app would end without asking its pages.
use std::error::Error;
use std::mem;
use std::ptr::{from_ref, null_mut};
#[cfg(not(target_os = "macos"))]
use std::sync::PoisonError;
use std::sync::{Mutex, OnceLock};

use objc2::ffi::class_addMethod;
use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
use objc2::{class, msg_send, sel};
use tao::event_loop::EventLoopProxy;

use crate::app::locked::locked;
use crate::window::News;

static NEWS: OnceLock<Mutex<EventLoopProxy<News>>> = OnceLock::new();
/// `NSTerminateCancel`. The app ends by itself once its last window has closed.
const NOT_YET: usize = 0;

type Answer = extern "C-unwind" fn(&AnyObject, Sel, *mut AnyObject) -> usize;

extern "C-unwind" fn should_terminate(_: &AnyObject, _: Sel, _: *mut AnyObject) -> usize {
    if let Some(news) = NEWS.get() {
        let news = locked(news);
        let _ = news.send_event(News::Quit);
    }
    NOT_YET
}

/// Gives the one that answers for the app (its delegate, which tao made) the answer that it lacks.
pub fn ask_first(news: EventLoopProxy<News>) -> Result<(), Box<dyn Error>> {
    let _ = NEWS.set(Mutex::new(news));
    // SAFETY: both give an object or nothing, and take nothing. This is the first thread, as the event loop was made on it.
    let (app, delegate): (Option<&AnyObject>, Option<&AnyObject>) = unsafe {
        let app: Option<&AnyObject> = msg_send![class!(NSApplication), sharedApplication];
        (app, app.and_then(|app| msg_send![app, delegate]))
    };
    let (app, delegate) = app.zip(delegate).ok_or("nothing answers for the app")?;
    let class = from_ref::<AnyClass>(delegate.class()).cast_mut();
    // SAFETY: a method is called with what its types say: `Q@:@` is a `usize` for the object, the selector and one more object.
    let is_added = unsafe {
        let answer = mem::transmute::<Answer, Imp>(should_terminate);
        class_addMethod(
            class,
            sel!(applicationShouldTerminate:),
            answer,
            c"Q@:@".as_ptr(),
        )
    };
    if !is_added.as_bool() {
        return Err("the app has an answer already".into());
    }
    // SAFETY: the same delegate is set again, so that the app looks anew at what it can answer. tao keeps it for as long as it runs.
    unsafe {
        let () = msg_send![app, setDelegate: null_mut::<AnyObject>()];
        let () = msg_send![app, setDelegate: delegate];
    }
    Ok(())
}
