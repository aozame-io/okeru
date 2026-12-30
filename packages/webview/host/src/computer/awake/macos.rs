use std::io::{Error, Result};

use objc2_core_foundation::CFString;

use super::{AppName, Awake};
use crate::app::texts::Texts;

#[link(name = "IOKit", kind = "framework")]
unsafe extern "C" {
    fn IOPMAssertionCreateWithName(
        kind: &CFString,
        level: u32,
        name: &CFString,
        id: *mut u32,
    ) -> i32;
    fn IOPMAssertionRelease(id: u32) -> i32;
}

const ON: u32 = 255;

pub struct Held(u32);

impl Held {
    pub fn new(what: Awake, app: &AppName, _: &Texts) -> Result<Self> {
        let kind = CFString::from_str(match what {
            Awake::System => "PreventUserIdleSystemSleep",
            Awake::Screen => "PreventUserIdleDisplaySleep",
        });
        let mut id = 0;
        // SAFETY: the words live until the call is over, and there is room for the number
        let said = unsafe {
            let app = CFString::from_str(app.as_ref());
            IOPMAssertionCreateWithName(&kind, ON, &app, &raw mut id)
        };
        match said {
            0 => Ok(Self(id)),
            said => Err(Error::other(format!("macOS says {said}"))),
        }
    }
}

impl Drop for Held {
    fn drop(&mut self) {
        // SAFETY: the number is of one that was not released before
        unsafe { IOPMAssertionRelease(self.0) };
    }
}
