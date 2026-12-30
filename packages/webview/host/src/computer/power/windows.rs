use std::ffi::c_void;
use std::io::{Error, Result};
use std::ptr;
use std::sync::{Mutex, OnceLock};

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
use crate::app::locked::locked;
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
        let news = locked(news);
        let _ = news.send_event(News::Slept(is_asleep));
    }
    0
}

pub fn watch(news: &EventLoopProxy<News>) -> Result<()> {
    let _ = NEWS.set(Mutex::new(news.clone()));
    let mut to = DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS {
        Callback: Some(heard),
        ..Default::default()
    };
    let mut registered = ptr::null_mut();
    // SAFETY: Windows copies what `to` says. The function is there for as long as the app runs, and so is what it uses
    let said = unsafe {
        let to = HANDLE((&raw mut to).cast());
        PowerRegisterSuspendResumeNotification(DEVICE_NOTIFY_CALLBACK, to, &raw mut registered)
    };
    said.ok().map_err(|error| Error::other(error.message()))
}
