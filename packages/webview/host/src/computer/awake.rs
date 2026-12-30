//! Keeps the computer awake while the app works. Each system ends it by itself when the app is gone, also after a crash.
use serde::Deserialize;

use crate::names::AppName;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Awake {
    /// The computer goes on, and the screen may go off.
    System,
    /// The screen stays on, and so does the computer.
    Screen,
}
/// Lasts until it is dropped.
pub use system::Held;

#[cfg(target_os = "macos")]
mod system {
    use std::io::{Error, Result};

    use objc2_core_foundation::CFString;

    use super::{AppName, Awake};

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
        pub fn new(what: Awake, app: &AppName) -> Result<Self> {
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
}

#[cfg(windows)]
mod system {
    use std::io::{Error, Result};

    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::Power::{
        PowerCreateRequest, PowerRequestDisplayRequired, PowerRequestSystemRequired,
        PowerSetRequest,
    };
    use windows::Win32::System::SystemServices::POWER_REQUEST_CONTEXT_VERSION;
    use windows::Win32::System::Threading::{
        POWER_REQUEST_CONTEXT_SIMPLE_STRING, REASON_CONTEXT, REASON_CONTEXT_0,
    };
    use windows::core::{HSTRING, Owned, PWSTR};

    use super::{AppName, Awake};

    /// Closing it takes back what was asked with it.
    pub struct Held {
        _request: Owned<HANDLE>,
    }
    // SAFETY: a handle of Windows is not bound to a thread
    unsafe impl Send for Held {}
    impl Held {
        pub fn new(what: Awake, app: &AppName) -> Result<Self> {
            let app = HSTRING::from(app.as_ref());
            let why = REASON_CONTEXT {
                Version: POWER_REQUEST_CONTEXT_VERSION,
                Flags: POWER_REQUEST_CONTEXT_SIMPLE_STRING,
                Reason: REASON_CONTEXT_0 {
                    SimpleReasonString: PWSTR(app.as_ptr().cast_mut()),
                },
            };
            let both = [PowerRequestSystemRequired, PowerRequestDisplayRequired];
            let wanted = match what {
                Awake::System => &both[..1],
                Awake::Screen => &both,
            };
            // SAFETY: the text lives until Windows has read it, and the handle is ours alone
            let request = unsafe {
                let request = PowerCreateRequest(&raw const why).map(|request| Owned::new(request));
                request.and_then(|request| {
                    for kind in wanted {
                        PowerSetRequest(*request, *kind)?;
                    }
                    Ok(request)
                })
            };
            let request = request.map_err(|error| Error::other(error.message()))?;
            Ok(Self { _request: request })
        }
    }
}

/// Over the bus of the desktop, which ends it when the connection of the app ends.
#[cfg(target_os = "linux")]
mod system {
    use std::io::{Error, ErrorKind, Result};

    use gtk::gio::{BusType, Cancellable, DBusCallFlags, DBusConnection, bus_get_sync};
    use gtk::glib::Variant;
    use gtk::glib::variant::ToVariant;

    use super::{AppName, Awake};

    /// Where to ask, and what the way back is called there.
    struct Place {
        name: &'static str,
        path: &'static str,
        back: &'static str,
    }
    /// GNOME, Cinnamon and others.
    const SESSION: Place = Place {
        name: "org.gnome.SessionManager",
        path: "/org/gnome/SessionManager",
        back: "Uninhibit",
    };
    /// KDE, Xfce and others have one for each.
    const POWER: Place = Place {
        name: "org.freedesktop.PowerManagement.Inhibit",
        path: "/org/freedesktop/PowerManagement/Inhibit",
        back: "UnInhibit",
    };
    const SCREEN: Place = Place {
        name: "org.freedesktop.ScreenSaver",
        path: "/org/freedesktop/ScreenSaver",
        back: "UnInhibit",
    };
    const NO_SUSPEND: u32 = 4;
    const NO_IDLE: u32 = 8;
    const LONGEST: i32 = 5000;

    impl Place {
        fn ask(&self, bus: &DBusConnection, method: &str, given: &Variant) -> Option<Variant> {
            // `PowerManagement.Inhibit` is what is asked, of a program with a shorter name
            let owner = self.name.trim_end_matches(".Inhibit");
            let flags = DBusCallFlags::NO_AUTO_START;
            let (given, no) = (Some(given), Cancellable::NONE);
            let said = bus.call_sync(
                Some(owner),
                self.path,
                self.name,
                method,
                given,
                None,
                flags,
                LONGEST,
                no,
            );
            said.ok()
        }
        fn hold(
            &'static self,
            bus: &DBusConnection,
            given: &Variant,
        ) -> Option<(&'static Self, u32)> {
            let said = self.ask(bus, "Inhibit", given)?;
            let (number,) = said.get::<(u32,)>()?;
            Some((self, number))
        }
    }

    pub struct Held {
        bus: DBusConnection,
        at: Vec<(&'static Place, u32)>,
    }
    impl Held {
        pub fn new(what: Awake, app: &AppName) -> Result<Self> {
            let nobody = || {
                let why = "nothing on this desktop keeps the computer awake";
                Error::new(ErrorKind::Unsupported, why)
            };
            let bus = bus_get_sync(BusType::Session, Cancellable::NONE).map_err(|_| nobody())?;
            let (app, why) = (app.as_ref(), "The app is working");
            let (flags, wanted) = match what {
                Awake::System => (NO_SUSPEND, &[&POWER][..]),
                Awake::Screen => (NO_SUSPEND | NO_IDLE, &[&POWER, &SCREEN][..]),
            };
            let session = SESSION.hold(&bus, &(app, 0u32, why, flags).to_variant());
            let at = session.map_or_else(
                || {
                    let ask = |place: &&'static Place| place.hold(&bus, &(app, why).to_variant());
                    wanted.iter().filter_map(ask).collect()
                },
                |held| vec![held],
            );
            let is_all = at
                .first()
                .is_some_and(|(place, _)| place.name == SESSION.name)
                || at.len() == wanted.len();
            // Dropped, it gives back the one that there was
            let held = Self { bus, at };
            if is_all { Ok(held) } else { Err(nobody()) }
        }
    }
    impl Drop for Held {
        fn drop(&mut self) {
            for (place, number) in &self.at {
                place.ask(&self.bus, place.back, &(*number,).to_variant());
            }
        }
    }
}
