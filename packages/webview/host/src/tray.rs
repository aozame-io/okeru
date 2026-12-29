//! Whether a desktop of Linux has taken the picture beside the clock.
//!
//! libayatana-appindicator (0.5.93) asks for the bus and for the one who shows the pictures at the same time. When it hears
//! of the second first, it has no bus to call them on, never tries again, and tells nobody. Then a new one has to be made.
use gtk::gio::prelude::*;
use gtk::gio::{BusType, Cancellable, DBusCallFlags, bus_get_sync};
use gtk::glib::translate::from_glib_none;
use gtk::glib::{self, VariantTy};
use std::time::Duration;
use tray_icon::TrayIcon;

/// After this long it is known: what may go wrong does so at once.
pub const SETTLED: Duration = Duration::from_secs(1);
/// So often a new one is made. More often than this it is not by chance.
pub const TRIES: u8 = 5;

/// There is somebody to show it, and they do not know of it.
pub fn is_lost(tray: &TrayIcon) -> bool {
    !is_connected(tray) && has_watcher()
}

/// The object of the library, which `AppIndicator` has and does not give.
unsafe fn object_in<T>(indicator: *const T) -> *mut glib::gobject_ffi::GObject {
    // It has nothing else in it, so the pointer is all there is
    const { assert!(size_of::<T>() == size_of::<*mut ()>() && align_of::<T>() == align_of::<*mut ()>()) };
    // SAFETY: as said above
    unsafe { indicator.cast::<*mut glib::gobject_ffi::GObject>().read() }
}
fn is_connected(tray: &TrayIcon) -> bool {
    // SAFETY: both live as long as the tray, and the object is given one more reference
    let object: glib::Object = unsafe { from_glib_none(object_in(tray.app_indicator())) };
    // One without this property cannot be asked, and is left as it is
    object.find_property("connected").is_none() || object.property("connected")
}
/// Whether there is somebody to show it.
pub fn has_watcher() -> bool {
    let Ok(bus) = bus_get_sync(BusType::Session, Cancellable::NONE) else {
        return false;
    };
    let said = bus.call_sync(
        Some("org.freedesktop.DBus"),
        "/org/freedesktop/DBus",
        "org.freedesktop.DBus",
        "NameHasOwner",
        Some(&("org.kde.StatusNotifierWatcher",).to_variant()),
        Some(VariantTy::new("(b)").expect("a type")),
        DBusCallFlags::NONE,
        500,
        Cancellable::NONE,
    );
    said.ok().and_then(|said| said.get::<(bool,)>()) == Some((true,))
}
