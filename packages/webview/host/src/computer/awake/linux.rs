//! Over the bus of the desktop, which ends it when the connection of the app ends.
use std::io::{Error, ErrorKind, Result};

use gtk::gio::{BusType, Cancellable, DBusCallFlags, DBusConnection, bus_get_sync};
use gtk::glib::Variant;
use gtk::glib::variant::ToVariant as _;

use super::{AppName, Awake};
use crate::app::texts::{Text, Texts};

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

    fn hold(&'static self, bus: &DBusConnection, given: &Variant) -> Option<(&'static Self, u32)> {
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
    pub fn new(what: Awake, app: &AppName, texts: &Texts) -> Result<Self> {
        let nobody = || {
            let why = "nothing on this desktop keeps the computer awake";
            Error::new(ErrorKind::Unsupported, why)
        };
        let bus = bus_get_sync(BusType::Session, Cancellable::NONE).map_err(|_| nobody())?;
        let (app, why) = (app.as_ref(), texts.say(Text::Working));
        let (flags, wanted) = match what {
            Awake::System => (NO_SUSPEND, &[&POWER][..]),
            Awake::Screen => (NO_SUSPEND | NO_IDLE, &[&POWER, &SCREEN][..]),
        };
        let session = SESSION.hold(&bus, &(app, 0_u32, &why, flags).to_variant());
        let at = session.map_or_else(
            || {
                let ask = |place: &&'static Place| place.hold(&bus, &(app, &why).to_variant());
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
