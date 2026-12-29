//! The entries of the app in the menu of a file in the Finder. A Mac calls them services. `Info.plist` lists them (`src/macApp.ts`), and
//! the Mac opens the app when one is chosen, and then asks it here.
use crate::launch::Launch;
use crate::window::News;
use objc2::ffi::class_addMethod;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
use objc2::{class, msg_send, sel};
use objc2_foundation::{NSArray, NSString, ns_string};
use std::error::Error;
use std::ffi::CStr;
use std::path::PathBuf;
use std::ptr::{from_ref, null};
use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::{Duration, Instant};
use tao::event_loop::EventLoopProxy;

static NEWS: OnceLock<Mutex<EventLoopProxy<News>>> = OnceLock::new();
/// Until when the Mac may still tell what it has opened the app for. If nothing comes until then, the app opens as always.
static WAITS: OnceLock<Instant> = OnceLock::new();
/// The Mac has said that it opened the app for something, and not only for itself.
const FOR_SOMETHING: Duration = Duration::from_secs(2);
/// It has not said yet why it did. What it was for came within 200 ms.
const FOR_WHO_KNOWS: Duration = Duration::from_secs(1);

#[link(name = "AppKit", kind = "framework")]
unsafe extern "C" {
    fn NSUpdateDynamicServices();
}

/// Until when to wait with a window that shows no file.
pub fn awaited() -> Option<Instant> {
    let end = *WAITS.get()?;
    (Instant::now() < end).then_some(end)
}

type Chosen =
    extern "C-unwind" fn(&AnyObject, Sel, &AnyObject, Option<&NSString>, *mut *mut AnyObject);
/// `data`: which entry it is. `NSMessage` in `Info.plist` is the first part of the name of this.
extern "C-unwind" fn chosen(
    _: &AnyObject,
    _: Sel,
    board: &AnyObject,
    data: Option<&NSString>,
    _: *mut *mut AnyObject,
) {
    note("CHOSEN");
    let launch = Launch {
        menu: data.and_then(|data| data.to_string().parse().ok()),
        paths: files_on(board),
        ..Launch::default()
    };
    if let Some(news) = NEWS.get() {
        let news = news.lock().unwrap_or_else(PoisonError::into_inner);
        let _ = news.send_event(News::Launch(launch));
    }
}
fn files_on(board: &AnyObject) -> Vec<PathBuf> {
    // SAFETY: the board gives an array of addresses for this class, or nothing. The options may be left out.
    let found: Option<Retained<NSArray<AnyObject>>> = unsafe {
        let kinds: Retained<AnyObject> = msg_send![class!(NSArray), arrayWithObject: class!(NSURL)];
        msg_send![board, readObjectsForClasses: &*kinds, options: null::<AnyObject>()]
    };
    let Some(found) = found else {
        return vec![];
    };
    (0..found.count())
        .filter_map(|at| {
            let one = found.objectAtIndex(at);
            // SAFETY: both are of every address, and take nothing
            let path: Option<Retained<NSString>> = unsafe {
                let is_file: bool = msg_send![&one, isFileURL];
                if is_file { msg_send![&one, path] } else { None }
            };
            path.map(|path| PathBuf::from(path.to_string()))
        })
        .collect()
}

/// DEBUG
pub fn note(what: &str) {
    use std::io::Write;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open("/tmp/okeru-note.txt")
    {
        let _ = writeln!(file, "{} {now} {what}", std::process::id());
    }
}
type Began = extern "C-unwind" fn(&AnyObject, Sel, &AnyObject);
extern "C-unwind" fn began(own: &AnyObject, _: Sel, notice: &AnyObject) {
    // SAFETY: a notice has a dictionary or nothing, and this entry of it is a number. Sent to nothing, each of these gives nothing.
    unsafe {
        let about: Option<Retained<AnyObject>> = msg_send![notice, userInfo];
        let said: Option<Retained<NSString>> = about
            .as_ref()
            .and_then(|about| msg_send![about, description]);
        let events: *mut AnyObject =
            msg_send![class!(NSAppleEventManager), sharedAppleEventManager];
        let event: Option<Retained<AnyObject>> = msg_send![events, currentAppleEvent];
        let event: Option<Retained<NSString>> =
            event.and_then(|event| msg_send![&event, description]);
        note(&format!("BEGAN {said:?} EVENT {event:?}"));
        let usual: Option<Retained<AnyObject>> = about.and_then(|about| {
            msg_send![&about, objectForKey: ns_string!("NSApplicationLaunchIsDefaultLaunchKey")]
        });
        let is_usual = usual.is_none_or(|usual| msg_send![&usual, boolValue]);
        // Some Macs begin the app for an entry before they say so, and then call it a usual one. One that the person opens has an event
        let events: *mut AnyObject =
            msg_send![class!(NSAppleEventManager), sharedAppleEventManager];
        let event: Option<Retained<AnyObject>> = msg_send![events, currentAppleEvent];
        // From a terminal there is never one
        let is_from_mac = std::os::unix::process::parent_id() == 1;
        let waits = match event {
            _ if !is_usual => Some(FOR_SOMETHING),
            None if is_from_mac => Some(FOR_WHO_KNOWS),
            _ => None,
        };
        if let Some(waits) = waits {
            let _ = WAITS.set(Instant::now() + waits);
        }
        // Only now: from here on it may be asked
        let app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
        let () = msg_send![app, setServicesProvider: own];
        // Else the Mac may look for them only at the next login
        NSUpdateDynamicServices();
    }
}

/// Gives the one that answers for the app (its delegate, which tao made) what the Mac calls when an entry is chosen.
pub fn listen(news: EventLoopProxy<News>) -> Result<(), Box<dyn Error>> {
    let _ = NEWS.set(Mutex::new(news));
    // SAFETY: both give an object or nothing, and take nothing. This is the first thread, as the event loop was made on it.
    let delegate: Option<&AnyObject> = unsafe {
        let app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
        msg_send![app, delegate]
    };
    let delegate = delegate.ok_or("nothing answers for the app")?;
    // SAFETY: a method is called with what its types say: `v@:@@^@` gives nothing, for the object, the selector, two more objects and a
    // place for an error. `v@:@` has one more object.
    let (chosen, began) = unsafe {
        (
            std::mem::transmute::<Chosen, Imp>(chosen),
            std::mem::transmute::<Began, Imp>(began),
        )
    };
    add(
        delegate,
        sel!(okeruOpen:userData:error:),
        chosen,
        c"v@:@@^@",
    )?;
    add(delegate, sel!(okeruBegan:), began, c"v@:@")?;
    // SAFETY: the delegate has this method now, and is there for as long as the app runs.
    unsafe {
        let center: *mut AnyObject = msg_send![class!(NSNotificationCenter), defaultCenter];
        let name = ns_string!("NSApplicationDidFinishLaunchingNotification");
        let () = msg_send![
            center,
            addObserver: delegate,
            selector: sel!(okeruBegan:),
            name: name,
            object: null::<AnyObject>()
        ];
    }
    Ok(())
}
fn add(to: &AnyObject, name: Sel, method: Imp, types: &CStr) -> Result<(), Box<dyn Error>> {
    let class = from_ref::<AnyClass>(to.class()).cast_mut();
    // SAFETY: `listen` gives types that fit the method.
    let is_added = unsafe { class_addMethod(class, name, method, types.as_ptr()) };
    is_added
        .as_bool()
        .then_some(())
        .ok_or_else(|| "the app has such a method already".into())
}
