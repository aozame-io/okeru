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
