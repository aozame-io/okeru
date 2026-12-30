//! `CoreBluetooth` asks the person, and `IOBluetooth` has the list. Both are opened only when an app wants them: every app would open
//! later if the window had them from the start.
use std::ffi::{CStr, c_void};
use std::io::{Error, ErrorKind, Result};
use std::ptr::null_mut;
use std::sync::Mutex;
use std::sync::mpsc::channel;
use std::time::{Duration, Instant};
use std::{ptr, thread};

use objc2::msg_send;
use objc2::rc::{Retained, autoreleasepool};
use objc2::runtime::{AnyClass, AnyObject};
use objc2_foundation::{NSArray, NSString};

use super::Device;
use crate::app::locked::locked;

const ASKS: &CStr = c"/System/Library/Frameworks/CoreBluetooth.framework/CoreBluetooth";
const LISTS: &CStr = c"/System/Library/Frameworks/IOBluetooth.framework/IOBluetooth";
/// `CBManagerAuthorization`
const NOT_ASKED: isize = 0;
const ALLOWED: isize = 3;
/// How long the person may think about it.
const ANSWER: Duration = Duration::from_secs(60);

fn class(framework: &CStr, name: &CStr) -> Result<&'static AnyClass> {
    // SAFETY: a part of the system, which stays open
    unsafe { libc::dlopen(framework.as_ptr(), libc::RTLD_LAZY) };
    AnyClass::get(name).ok_or_else(|| Error::other("this Mac has no Bluetooth"))
}

unsafe extern "C" {
    static _dispatch_main_q: c_void;
    fn dispatch_async_f(
        queue: *const c_void,
        context: *mut c_void,
        work: extern "C" fn(*mut c_void),
    );
}

type Task = Box<dyn FnOnce() + Send>;

extern "C" fn run(task: *mut c_void) {
    // SAFETY: `on_first` gave it, and only once
    let task = unsafe { Box::from_raw(task.cast::<Task>()) };
    task();
}

/// `IOBluetooth` is only for the first thread.
fn on_first<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T> {
    let (give, take) = channel();
    let task: Task = Box::new(move || {
        let _ = give.send(work());
    });
    let task = Box::into_raw(Box::new(task)).cast();
    // SAFETY: the queue is there for as long as the program, and `run` takes the task
    unsafe { dispatch_async_f(&raw const _dispatch_main_q, task, run) };
    take.recv().map_err(Error::other)
}

fn may_use() -> Result<()> {
    // One question at a time, whoever wants to know
    static ASKING: Mutex<()> = Mutex::new(());
    let _one = locked(&ASKING);
    let manager = class(ASKS, c"CBCentralManager")?;
    let state = || -> isize {
        // SAFETY: a property of the class, from macOS 10.15 on
        unsafe { msg_send![manager, authorization] }
    };
    if state() == NOT_ASKED {
        // The Mac asks when there is one, for as long as there is. It is let go of on the same thread
        let asks = on_first(move || {
            // SAFETY: it may be without somebody to tell and without a queue
            let new: Option<Retained<AnyObject>> = unsafe {
                let new: *mut AnyObject = msg_send![manager, alloc];
                let new: *mut AnyObject = msg_send![
                    new,
                    initWithDelegate: null_mut::<AnyObject>(),
                    queue: null_mut::<AnyObject>()
                ];
                Retained::from_raw(new)
            };
            new.map(|new| Retained::into_raw(new).expose_provenance())
        })?;
        let end = Instant::now() + ANSWER;
        while state() == NOT_ASKED && Instant::now() < end {
            thread::sleep(Duration::from_millis(200));
        }
        if let Some(asks) = asks {
            on_first(move || {
                let asks: *mut AnyObject = ptr::with_exposed_provenance_mut(asks);
                // SAFETY: it is the one from above, and nothing else has it
                drop(unsafe { Retained::from_raw(asks) });
            })?;
        }
    }
    if state() == ALLOWED {
        Ok(())
    } else {
        Err(Error::new(
            ErrorKind::PermissionDenied,
            "the person has not allowed the app to use Bluetooth",
        ))
    }
}

pub fn list() -> Result<Vec<Device>> {
    may_use()?;
    let kind = class(LISTS, c"IOBluetoothDevice")?;
    on_first(move || {
        autoreleasepool(|_| {
            // SAFETY: it gives an array of devices, or nothing
            let all: Option<Retained<NSArray<AnyObject>>> =
                unsafe { msg_send![kind, pairedDevices] };
            let devices = all.iter().flat_map(|all| all.iter());
            devices
                .map(|device| {
                    // SAFETY: both are of every device
                    let (name, connected): (Option<Retained<NSString>>, bool) =
                        unsafe { (msg_send![&device, name], msg_send![&device, isConnected]) };
                    Device {
                        name: name.map_or_default(|name| name.to_string()),
                        connected,
                    }
                })
                .collect()
        })
    })
}
