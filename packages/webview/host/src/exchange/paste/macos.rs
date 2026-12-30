//! A Mac lets an app press keys for others only when the person has allowed it in the settings: under "Accessibility", which macOS 27.3
//! has named "System & App Protection Override" and split up. There it can be allowed for some apps only, and then keys for the others
//! are thrown away without a word, so each app is asked for something harmless first.
use std::cell::RefCell;
use std::ffi::c_void;
use std::process;
use std::ptr::{NonNull, null, null_mut};
use std::rc::Rc;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool};
use objc2::{class, msg_send};
use objc2_foundation::{NSString, ns_string};

use super::Front;
use crate::person::settings;

type Ref = *const c_void;
#[link(name = "AppKit", kind = "framework")]
unsafe extern "C" {
    static NSWorkspaceApplicationKey: &'static NSString;
    static NSWorkspaceDidActivateApplicationNotification: &'static NSString;
}

#[link(name = "ApplicationServices", kind = "framework")]
unsafe extern "C" {
    static kAXTrustedCheckOptionPrompt: &'static NSString;
    fn AXIsProcessTrusted() -> u8;
    fn AXIsProcessTrustedWithOptions(options: *const AnyObject) -> u8;
    fn AXUIElementCreateApplication(process: i32) -> Ref;
    fn AXUIElementSetMessagingTimeout(element: Ref, seconds: f32) -> i32;
    fn AXUIElementCopyAttributeValue(element: Ref, name: &NSString, value: *mut Ref) -> i32;
    fn CGRequestPostEventAccess() -> bool;
    fn CGEventCreateKeyboardEvent(source: Ref, key: u16, is_down: bool) -> Ref;
    fn CGEventSetFlags(event: Ref, flags: u64);
    fn CGEventPost(place: u32, event: Ref);
}

#[link(name = "CoreFoundation", kind = "framework")]
unsafe extern "C" {
    fn CFRelease(what: Ref);
    fn CFDataGetBytePtr(data: Ref) -> *const u8;
}

#[link(name = "Carbon", kind = "framework")]
unsafe extern "C" {
    static kTISPropertyUnicodeKeyLayoutData: Ref;
    fn TISCopyCurrentASCIICapableKeyboardLayoutInputSource() -> Ref;
    fn TISGetInputSourceProperty(source: Ref, name: Ref) -> Ref;
    fn LMGetKbdType() -> u8;
    fn UCKeyTranslate(
        layout: *const u8,
        key: u16,
        action: u16,
        held: u32,
        keyboard: u32,
        options: u32,
        dead: *mut u32,
        most: usize,
        length: *mut usize,
        text: *mut u16,
    ) -> i32;
}

/// `kAXErrorAPIDisabled`: not allowed for this app.
const REFUSED: i32 = -25211;
/// `kCGEventFlagMaskCommand`.
const COMMAND: u64 = 0x10_0000;
/// `kCGSessionEventTap`. Keys that come in further down are thrown away when only some apps are allowed.
const SESSION: u32 = 1;
/// Where V is on most keyboards.
const V: u16 = 9;
/// Whoever has just allowed it there wants to go on where they were before.
const SETTINGS: &str = "com.apple.systempreferences";

type App = Retained<AnyObject>;
/// The number of its process.
pub type Target = i32;

fn workspace() -> Retained<AnyObject> {
    // SAFETY: it takes nothing, and always gives the one that there is.
    unsafe { msg_send![class!(NSWorkspace), sharedWorkspace] }
}

fn in_front() -> Option<App> {
    // SAFETY: it takes nothing, and gives an app or nothing.
    unsafe { msg_send![&workspace(), frontmostApplication] }
}

fn process(app: &AnyObject) -> i32 {
    // SAFETY: it takes nothing, and gives a `pid_t`.
    unsafe { msg_send![app, processIdentifier] }
}

/// One with windows, and neither this one nor the settings.
fn is_other(app: &AnyObject) -> bool {
    // SAFETY: both take nothing. The first gives an `NSInteger`, 0 for an app that is in the Dock, and the second a text or nothing.
    let (kind, id): (isize, Option<Retained<NSString>>) = unsafe {
        (
            msg_send![app, activationPolicy],
            msg_send![app, bundleIdentifier],
        )
    };
    let is_own = u32::try_from(process(app)) == Ok(process::id());
    !is_own && kind == 0 && id.is_none_or(|id| id.to_string() != SETTINGS)
}

pub struct Others {
    last: Rc<RefCell<Option<App>>>,
    /// Tells of each app that comes to the front, for as long as this is kept.
    _watch: Retained<AnyObject>,
}

impl Others {
    /// Looks from now on which app is in front. On the first thread.
    #[expect(clippy::unnecessary_wraps, reason = "Linux may have no way")]
    pub fn new() -> Option<Self> {
        let last = Rc::new(RefCell::new(in_front().filter(|app| is_other(app))));
        let seen = Rc::clone(&last);
        let hear = RcBlock::new(move |news: NonNull<AnyObject>| {
            // SAFETY: a notification may have a dictionary, and this one has the app under this name.
            let app: Option<App> = unsafe {
                let more: Option<App> = msg_send![news.as_ref(), userInfo];
                more.and_then(|more| msg_send![&more, objectForKey: NSWorkspaceApplicationKey])
            };
            if let Some(app) = app.filter(|app| is_other(app)) {
                *seen.borrow_mut() = Some(app);
            }
        });
        // SAFETY: the types are as the method wants them. Without a queue it is called where the news come up, which is this thread.
        let watch = unsafe {
            let centre: Retained<AnyObject> = msg_send![&workspace(), notificationCenter];
            msg_send![
                &centre,
                addObserverForName: NSWorkspaceDidActivateApplicationNotification,
                object: null::<AnyObject>(),
                queue: null::<AnyObject>(),
                usingBlock: &*hear
            ]
        };
        Some(Self {
            last,
            _watch: watch,
        })
    }

    /// Whether the person has allowed it, perhaps for some apps only.
    #[expect(clippy::unused_self, reason = "the other systems have to look")]
    pub fn may(&self) -> bool {
        // SAFETY: it takes nothing.
        unsafe { AXIsProcessTrusted() != 0 }
    }

    /// The Mac asks the person, and shows them where to allow it. From macOS 27.3 on it asks nothing: it only puts the app where it can be
    /// chosen, so the settings are opened here.
    pub fn ask(&self) -> bool {
        if self.may() {
            return true;
        }
        if settings::is_split() {
            // SAFETY: it takes nothing.
            unsafe { CGRequestPostEventAccess() };
            settings::open(settings::PASTE);
        } else {
            // SAFETY: a dictionary with a truth under this name is what the function reads.
            unsafe {
                let yes: Retained<AnyObject> =
                    msg_send![class!(NSNumber), numberWithBool: Bool::YES];
                let options: Retained<AnyObject> = msg_send![
                    class!(NSDictionary),
                    dictionaryWithObject: &*yes,
                    forKey: kAXTrustedCheckOptionPrompt
                ];
                AXIsProcessTrustedWithOptions(&raw const *options);
            }
        }
        false
    }

    /// The one that it goes to, if there is one and keys are allowed there.
    pub fn go(&self) -> Option<Target> {
        let last = self.last.borrow();
        let app = last.as_ref()?;
        let target = process(app);
        // SAFETY: it takes nothing.
        let has_ended: bool = unsafe { msg_send![app, isTerminated] };
        if has_ended || (settings::is_split() && !takes_keys(target)) {
            return None;
        }
        if in_front().is_some_and(|front| process(&front) == target) {
            return Some(target);
        }
        // SAFETY: it takes a set of options, here none, and says whether it was asked for.
        let goes: bool = unsafe { msg_send![app, activateWithOptions: 0_usize] };
        goes.then_some(target)
    }

    #[expect(clippy::unused_self, reason = "the other systems have to look")]
    pub fn front(&self, target: Target) -> Front {
        match in_front() {
            Some(app) if process(&app) == target => Front::Target,
            Some(app) if is_other(&app) => Front::Other,
            _ => Front::Neither,
        }
    }

    #[expect(clippy::unused_self, reason = "Linux has to know where")]
    pub fn press(&self) -> bool {
        let key = key_of_v();
        [true, false].iter().all(|is_down| {
            // SAFETY: what is made here is given back here.
            unsafe {
                let event = CGEventCreateKeyboardEvent(null(), key, *is_down);
                if event.is_null() {
                    return false;
                }
                // Only this one, whatever the person holds
                CGEventSetFlags(event, COMMAND);
                CGEventPost(SESSION, event);
                CFRelease(event);
            }
            true
        })
    }
}

/// Asks the app what it is, and looks only at whether it may be asked. A Mac that is to ask the person first does so now.
fn takes_keys(process: i32) -> bool {
    let mut role: Ref = null_mut();
    // SAFETY: what is made here is given back here.
    let said = unsafe {
        let app = AXUIElementCreateApplication(process);
        if app.is_null() {
            return false;
        }
        AXUIElementSetMessagingTimeout(app, 0.5);
        let said = AXUIElementCopyAttributeValue(app, ns_string!("AXRole"), &raw mut role);
        if !role.is_null() {
            CFRelease(role);
        }
        CFRelease(app);
        said
    };
    said != REFUSED
}

/// Where the letter is while Command is held: on a Dvorak keyboard the usual place would be Command+K, which does something else.
fn key_of_v() -> u16 {
    // SAFETY: this is the first thread, as these functions want it. The layout belongs to the source, which is kept until the end.
    unsafe {
        let source = TISCopyCurrentASCIICapableKeyboardLayoutInputSource();
        if source.is_null() {
            return V;
        }
        let data = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData);
        let is_v = |key: &u16| {
            let (mut dead, mut length, mut text) = (0, 0, [0_u16; 4]);
            // 3: what the key shows. 1: Command. 1: without waiting for a second key
            let said = UCKeyTranslate(
                CFDataGetBytePtr(data),
                *key,
                3,
                1,
                LMGetKbdType().into(),
                1,
                &raw mut dead,
                text.len(),
                &raw mut length,
                text.as_mut_ptr(),
            );
            said == 0 && length == 1 && text[0] == u16::from(b'v')
        };
        let key = (!data.is_null())
            .then(|| (0..128).find(is_v))
            .flatten()
            .unwrap_or(V);
        CFRelease(source);
        key
    }
}
