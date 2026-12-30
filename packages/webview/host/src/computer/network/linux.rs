//! Avahi, which listens on most desktops of Linux, over D-Bus (`org.freedesktop.Avahi.Server.xml` of Avahi 0.8).
use std::cell::RefCell;
use std::io::{Error, Result};
use std::rc::Rc;
use std::time::{Duration, Instant};
use std::{fmt, result, thread};

use gtk::gio::{
    BusType, Cancellable, DBusCallFlags, DBusConnection, DBusSignalFlags, bus_get_sync,
};
use gtk::glib;
use gtk::glib::variant::ObjectPath;
use gtk::glib::{MainContext, Variant};

use super::{ANSWER, Device, details, without_dot};
use crate::names::ServiceType;

const AVAHI: &str = "org.freedesktop.Avahi";
const BROWSER: &str = "org.freedesktop.Avahi.ServiceBrowser";
/// Any network, and any kind of address.
const ANY: i32 = -1;
const IPV4: i32 = 0;

/// The network, and the kind of address that it was heard over.
pub type Way = (i32, i32);

fn failed(error: impl fmt::Display) -> Error {
    Error::other(format!("Avahi does not answer: {error}"))
}

fn call(
    bus: &DBusConnection,
    (path, interface, method): (&str, &str, &str),
    given: Option<&Variant>,
) -> result::Result<Variant, glib::Error> {
    let longest = i32::try_from(ANSWER.as_millis()).unwrap_or(i32::MAX);
    bus.call_sync(
        Some(AVAHI),
        path,
        interface,
        method,
        given,
        None,
        DBusCallFlags::NONE,
        longest,
        Cancellable::NONE,
    )
}

pub fn browse(service: &ServiceType, wait: Duration) -> Result<Vec<(String, Way)>> {
    // What is heard comes to the thread that listens, and not to the first one, which has the windows
    let context = MainContext::new();
    context
        .with_thread_default(|| listen(&context, service, wait))
        .map_err(failed)?
}

fn listen(
    context: &MainContext,
    service: &ServiceType,
    wait: Duration,
) -> Result<Vec<(String, Way)>> {
    let bus = bus_get_sync(BusType::System, Cancellable::NONE).map_err(failed)?;
    let wanted = (ANY, ANY, service.as_ref(), "local", 0_u32).into();
    // It begins only when somebody listens to it
    let server = (
        "/",
        "org.freedesktop.Avahi.Server2",
        "ServiceBrowserPrepare",
    );
    let made = call(&bus, server, Some(&wanted)).map_err(failed)?;
    let (path,): (ObjectPath,) = made.get().ok_or_else(|| failed("it gave no browser"))?;
    let found = Rc::new(RefCell::new(vec![]));
    let heard = Rc::clone(&found);
    let subscription = bus.subscribe_to_signal(
        Some(AVAHI),
        Some(BROWSER),
        Some("ItemNew"),
        Some(path.as_str()),
        None,
        DBusSignalFlags::NONE,
        move |signal| {
            type New = (i32, i32, String, String, String, u32);
            if let Some((network, kind, name, ..)) = signal.parameters.get::<New>() {
                heard.borrow_mut().push((name, (network, kind)));
            }
        },
    );
    let begun = call(&bus, (path.as_str(), BROWSER, "Start"), None);
    let end = Instant::now() + wait;
    while begun.is_ok() && Instant::now() < end {
        if !context.iteration(false) {
            thread::sleep(Duration::from_millis(20));
        }
    }
    drop(subscription);
    let _ = call(&bus, (path.as_str(), BROWSER, "Free"), None);
    begun.map_err(failed)?;
    let mut found = found.take();
    // An address of the older kind is the one that everything takes
    found.sort_by_key(|(_, (_, kind))| *kind != IPV4);
    Ok(found)
}

pub fn resolve(service: &ServiceType, name: &str, (network, kind): Way) -> Option<Device> {
    let bus = bus_get_sync(BusType::System, Cancellable::NONE).ok()?;
    let wanted = (network, kind, name, service.as_ref(), "local", kind, 0_u32).into();
    let server = ("/", "org.freedesktop.Avahi.Server", "ResolveService");
    let said = call(&bus, server, Some(&wanted)).ok()?;
    // network, kind, name, service, domain, host, kind of address, address, port, details, flags
    let parts: Vec<Vec<u8>> = said.child_value(9).get()?;
    Some(Device {
        name: name.to_owned(),
        host: without_dot(said.child_value(5).str()?),
        address: said.child_value(7).str()?.parse().ok()?,
        port: said.child_value(8).get()?,
        details: details(parts.iter().map(Vec::as_slice)),
    })
}
