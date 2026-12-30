//! `BlueZ`, which has the Bluetooth of Linux, over D-Bus (`org.bluez.Device1`).
use std::io::{Error, Result};

use gtk::gio::{BusType, Cancellable, DBusCallFlags, DBusError, bus_get_sync};
use gtk::glib::VariantDict;

use super::Device;

const BLUEZ: &str = "org.bluez";
const LONGEST: i32 = 5000;

pub fn list() -> Result<Vec<Device>> {
    let failed = |error| Error::other(format!("BlueZ does not answer: {error}"));
    let bus = bus_get_sync(BusType::System, Cancellable::NONE).map_err(failed)?;
    let answer = bus.call_sync(
        Some(BLUEZ),
        "/",
        "org.freedesktop.DBus.ObjectManager",
        "GetManagedObjects",
        None,
        None,
        DBusCallFlags::NONE,
        LONGEST,
        Cancellable::NONE,
    );
    let all = match answer {
        Ok(all) => all,
        // A computer without Bluetooth often has no BlueZ either
        Err(error)
            if [DBusError::ServiceUnknown, DBusError::NameHasNoOwner]
                .iter()
                .any(|kind| error.matches(*kind)) =>
        {
            return Ok(vec![]);
        }
        Err(error) => return Err(failed(error)),
    };
    // (a{oa{sa{sv}}}): each thing, what it can do, and what is known of that
    let things = all.child_value(0);
    let devices = things.iter().filter_map(|thing| {
        let sides = thing.child_value(1);
        let device = sides
            .iter()
            .find(|side| side.child_value(0).str() == Some("org.bluez.Device1"))?;
        let known = VariantDict::new(Some(&device.child_value(1)));
        let is = |name| known.lookup::<bool>(name).ok().flatten().unwrap_or(false);
        let connected = is("Connected");
        // It also has those that were only near
        (connected || is("Paired")).then(|| Device {
            name: known.lookup("Alias").ok().flatten().unwrap_or_default(),
            connected,
        })
    });
    Ok(devices.collect())
}
