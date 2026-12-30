use std::fs::read_to_string;
use std::io::{Error, ErrorKind, Result};
use std::path::Path;
use std::{fs, mem};

use gtk::gio::{BusType, Cancellable, DBusSignalFlags, bus_get_sync};
use tao::event_loop::EventLoopProxy;

use super::{Power, WITHOUT};
use crate::window::News;

pub fn read() -> Power {
    read_in(Path::new("/sys/class/power_supply"))
}

/// Each folder in it is a battery, or something that gives power.
pub fn read_in(folder: &Path) -> Power {
    let all = fs::read_dir(folder).into_iter().flatten().flatten();
    let (mut parts, mut states, mut online) = (vec![], vec![], None);
    for path in all.map(|one| one.path()) {
        let get = |name: &str| {
            let text = read_to_string(path.join(name)).unwrap_or_default();
            text.trim().to_owned()
        };
        // That of a mouse or a keyboard
        if get("scope") == "Device" {
            continue;
        }
        if get("type") == "Battery" {
            if let Ok(part) = get("capacity").parse::<u32>() {
                parts.push(part.min(100));
                states.push(get("status"));
            }
        } else if let Ok(is_on) = get("online").parse::<u32>() {
            online = Some(online.unwrap_or(false) || is_on > 0);
        }
    }
    let Ok(count @ 1..) = u32::try_from(parts.len()) else {
        return WITHOUT;
    };
    let is = |word: &str| states.iter().any(|state| state == word);
    Power {
        battery: Some(f64::from(parts.iter().sum::<u32>()) / f64::from(count * 100)),
        is_charging: is("Charging"),
        is_plugged_in: online.unwrap_or_else(|| !is("Discharging")),
    }
}

/// systemd says it to all.
pub fn watch(news: &EventLoopProxy<News>) -> Result<()> {
    let bus = bus_get_sync(BusType::System, Cancellable::NONE).map_err(|error| {
        let why = format!("nothing here says when the computer sleeps: {error}");
        Error::new(ErrorKind::Unsupported, why)
    })?;
    let news = news.clone();
    let listens = bus.subscribe_to_signal(
        Some("org.freedesktop.login1"),
        Some("org.freedesktop.login1.Manager"),
        Some("PrepareForSleep"),
        Some("/org/freedesktop/login1"),
        None,
        DBusSignalFlags::NONE,
        move |signal| {
            if let Some((is_asleep,)) = signal.parameters.get::<(bool,)>() {
                let _ = news.send_event(News::Slept(is_asleep));
            }
        },
    );
    #[expect(clippy::mem_forget, reason = "for as long as the app runs")]
    mem::forget(listens);
    Ok(())
}
