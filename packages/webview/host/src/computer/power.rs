//! The battery, and when the computer goes to sleep and wakes up again.
use serde::Serialize;

/// `powerInfo()` of `src/inPage.ts`.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Power {
    /// From 0 to 1. A computer without a battery has none.
    battery: Option<f64>,
    is_charging: bool,
    is_plugged_in: bool,
}
/// A battery that is neither charged nor used is plugged in.
const WITHOUT: Power = Power {
    battery: None,
    is_charging: false,
    is_plugged_in: true,
};
pub use system::{read, watch};

#[cfg(target_os = "macos")]
mod system {
    use std::io::Result;
    use std::ptr::{NonNull, null};

    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use objc2_core_foundation::{
        CFArray, CFBoolean, CFDictionary, CFNumber, CFRetained, CFString, CFType,
    };
    use objc2_foundation::NSString;
    use tao::event_loop::EventLoopProxy;

    use super::{Power, WITHOUT};
    use crate::window::News;

    #[link(name = "IOKit", kind = "framework")]
    unsafe extern "C" {
        fn IOPSCopyPowerSourcesInfo() -> Option<NonNull<CFType>>;
        fn IOPSCopyPowerSourcesList(info: &CFType) -> Option<NonNull<CFArray<CFType>>>;
        fn IOPSGetPowerSourceDescription(
            info: &CFType,
            source: &CFType,
        ) -> Option<NonNull<CFDictionary<CFString, CFType>>>;
    }

    pub fn read() -> Power {
        // SAFETY: what a function with `Copy` in its name gives is ours, and the others lend it for as long as `info` is there
        unsafe {
            let Some(info) = IOPSCopyPowerSourcesInfo() else {
                return WITHOUT;
            };
            let info = CFRetained::from_raw(info);
            let Some(all) = IOPSCopyPowerSourcesList(&info) else {
                return WITHOUT;
            };
            let all = CFRetained::from_raw(all).to_vec();
            let mut told = all.iter().filter_map(|source| {
                let source = IOPSGetPowerSourceDescription(&info, source)?;
                battery(source.as_ref())
            });
            told.next().unwrap_or(WITHOUT)
        }
    }
    /// Nothing for what is not in the computer, such as one that stands beside it.
    fn battery(source: &CFDictionary<CFString, CFType>) -> Option<Power> {
        let get = |key: &str| source.get(&CFString::from_str(key));
        let is = |key: &str, word: &str| {
            let said = get(key).and_then(|said| said.downcast::<CFString>().ok());
            said.is_some_and(|said| said.to_string() == word)
        };
        let number = |key: &str| get(key)?.downcast::<CFNumber>().ok()?.as_f64();
        if !is("Type", "InternalBattery") {
            return None;
        }
        let part = number("Current Capacity")? / number("Max Capacity")?.max(1.0);
        let is_charging = get("Is Charging").and_then(|said| said.downcast::<CFBoolean>().ok());
        Some(Power {
            battery: Some(part.clamp(0.0, 1.0)),
            is_charging: is_charging.is_some_and(|said| said.as_bool()),
            is_plugged_in: is("Power Source State", "AC Power"),
        })
    }

    #[expect(clippy::unnecessary_wraps, reason = "the other systems can refuse it")]
    pub fn watch(news: &EventLoopProxy<News>) -> Result<()> {
        listen(true, "NSWorkspaceWillSleepNotification", news.clone());
        listen(false, "NSWorkspaceDidWakeNotification", news.clone());
        Ok(())
    }
    fn listen(is_asleep: bool, name: &str, news: EventLoopProxy<News>) {
        let block = RcBlock::new(move |_: NonNull<AnyObject>| {
            let _ = news.send_event(News::Slept(is_asleep));
        });
        let name = NSString::from_str(name);
        // SAFETY: the forms are those of `NSNotificationCenter`. Without a queue the block runs where the notification is sent, which is
        // the first thread
        unsafe {
            let workspace: Retained<AnyObject> = msg_send![class!(NSWorkspace), sharedWorkspace];
            let center: Retained<AnyObject> = msg_send![&workspace, notificationCenter];
            let none: *const AnyObject = null();
            // The center keeps what listens for as long as the app runs
            let _: Retained<AnyObject> = msg_send![
                &center,
                addObserverForName: &*name,
                object: none,
                queue: none,
                usingBlock: &*block
            ];
        }
    }
}

#[cfg(windows)]
mod system {
    use std::ffi::c_void;
    use std::io::{Error, Result};
    use std::sync::{Mutex, OnceLock, PoisonError};

    use tao::event_loop::EventLoopProxy;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::Power::{
        DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS, GetSystemPowerStatus,
        PowerRegisterSuspendResumeNotification, SYSTEM_POWER_STATUS,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        DEVICE_NOTIFY_CALLBACK, PBT_APMRESUMEAUTOMATIC, PBT_APMSUSPEND,
    };

    use super::{Power, WITHOUT};
    use crate::window::News;

    const CHARGES: u8 = 8;
    const NO_BATTERY: u8 = 128;
    const UNKNOWN: u8 = 255;
    pub fn read() -> Power {
        let mut said = SYSTEM_POWER_STATUS::default();
        // SAFETY: there is room for what Windows writes
        let is_known = unsafe { GetSystemPowerStatus(&raw mut said) }.is_ok();
        if !is_known || said.BatteryFlag == UNKNOWN || said.BatteryFlag & NO_BATTERY != 0 {
            return WITHOUT;
        }
        Power {
            battery: Some(f64::from(said.BatteryLifePercent) / 100.0).filter(|part| *part <= 1.0),
            is_charging: said.BatteryFlag & CHARGES != 0,
            is_plugged_in: said.ACLineStatus == 1,
        }
    }

    static NEWS: OnceLock<Mutex<EventLoopProxy<News>>> = OnceLock::new();
    unsafe extern "system" fn heard(_: *const c_void, what: u32, _: *const c_void) -> u32 {
        let is_asleep = match what {
            PBT_APMSUSPEND => true,
            PBT_APMRESUMEAUTOMATIC => false,
            _ => return 0,
        };
        if let Some(news) = NEWS.get() {
            let news = news.lock().unwrap_or_else(PoisonError::into_inner);
            let _ = news.send_event(News::Slept(is_asleep));
        }
        0
    }
    pub fn watch(news: &EventLoopProxy<News>) -> Result<()> {
        NEWS.get_or_init(|| Mutex::new(news.clone()));
        let mut to = DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS {
            Callback: Some(heard),
            ..Default::default()
        };
        let mut registered = std::ptr::null_mut();
        // SAFETY: Windows copies what `to` says. The function is there for as long as the app runs, and so is what it uses
        let said = unsafe {
            let to = HANDLE((&raw mut to).cast());
            PowerRegisterSuspendResumeNotification(DEVICE_NOTIFY_CALLBACK, to, &raw mut registered)
        };
        said.ok().map_err(|error| Error::other(error.message()))
    }
}

#[cfg(target_os = "linux")]
mod system {
    use std::fs::read_to_string;
    use std::io::{Error, ErrorKind, Result};
    use std::path::Path;

    use gtk::gio::{BusType, Cancellable, DBusSignalFlags, bus_get_sync};
    use tao::event_loop::EventLoopProxy;

    use super::{Power, WITHOUT};
    use crate::window::News;

    pub fn read() -> Power {
        read_in(Path::new("/sys/class/power_supply"))
    }
    /// Each folder in it is a battery, or something that gives power.
    pub fn read_in(folder: &Path) -> Power {
        let all = std::fs::read_dir(folder).into_iter().flatten().flatten();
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
        std::mem::forget(listens);
        Ok(())
    }
}

#[cfg(test)]
#[cfg(target_os = "linux")]
mod tests {
    use std::path::Path;

    use super::system::read_in;
    use super::{Power, WITHOUT};

    fn supply(folder: &Path, name: &str, files: &[(&str, &str)]) {
        let folder = folder.join(name);
        std::fs::create_dir_all(&folder).unwrap();
        for (file, text) in files {
            std::fs::write(folder.join(file), format!("{text}\n")).unwrap();
        }
    }

    #[test]
    fn a_battery_is_read_and_not_that_of_a_mouse() {
        let folder = std::env::temp_dir().join(format!("okeru-power-{}", std::process::id()));
        let mouse = [("type", "Battery"), ("scope", "Device"), ("capacity", "5")];
        supply(&folder, "hidpp_battery_0", &mouse);
        assert_eq!(read_in(&folder), WITHOUT);
        supply(&folder, "AC", &[("type", "Mains"), ("online", "0")]);
        let battery = |state| [("type", "Battery"), ("capacity", "42"), ("status", state)];
        supply(&folder, "BAT0", &battery("Discharging"));
        let used = Power {
            battery: Some(0.42),
            is_charging: false,
            is_plugged_in: false,
        };
        assert_eq!(read_in(&folder), used);
        supply(&folder, "AC", &[("online", "1")]);
        supply(&folder, "BAT0", &battery("Charging"));
        let charged = Power {
            is_charging: true,
            is_plugged_in: true,
            ..used
        };
        assert_eq!(read_in(&folder), charged);
        std::fs::remove_dir_all(folder).unwrap();
        assert_eq!(read_in(Path::new("/none")), WITHOUT);
    }
}
