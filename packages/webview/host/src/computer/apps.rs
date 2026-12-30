//! The apps that the person has open (`apps`): what they are called, and which one is in front. No titles of windows, for they have the
//! names of files and people in them, and nothing that ends or changes another app.
#[cfg(target_os = "linux")]
#[path = "apps/linux.rs"]
mod on_linux;
#[cfg(windows)]
#[path = "apps/windows.rs"]
mod on_windows;

#[cfg(target_os = "linux")]
use std::env;
use std::io;

#[cfg(target_os = "macos")]
use objc2::rc;
/// Those that the taskbar shows.
#[cfg(windows)]
use on_windows::all;
use serde::Serialize;

/// One of `openApps()` of `src/inPage.ts`.
#[derive(Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct App {
    /// What the system knows it by, such as `com.apple.Safari`, `chrome.exe` or `org.mozilla.firefox`. It is the same in every language.
    id: String,
    name: String,
    /// Nothing where the system does not tell.
    is_front: Option<bool>,
}

/// Each app once, however many windows it has.
pub fn read() -> io::Result<Vec<App>> {
    Ok(once(all()?))
}

fn once(all: Vec<App>) -> Vec<App> {
    let mut apps: Vec<App> = vec![];
    for app in all {
        match apps.iter_mut().find(|one| one.id == app.id) {
            Some(one) => one.is_front = one.is_front.max(app.is_front),
            None => apps.push(app),
        }
    }
    apps.sort_by_cached_key(|app| app.name.to_lowercase());
    apps
}

/// Those that the Dock shows.
#[cfg(target_os = "macos")]
#[expect(clippy::unnecessary_wraps, reason = "the other systems can fail")]
fn all() -> io::Result<Vec<App>> {
    use objc2_app_kit::{NSApplicationActivationPolicy, NSWorkspace};
    // This is no thread of the system, and what it hands out would stay
    Ok(rc::autoreleasepool(|_| {
        let place = NSWorkspace::sharedWorkspace();
        let front = place.frontmostApplication();
        let front = front.map(|app| app.processIdentifier());
        let apps = place.runningApplications();
        let shown = apps
            .iter()
            .filter(|app| app.activationPolicy() == NSApplicationActivationPolicy::Regular);
        shown
            .filter_map(|app| {
                let name = app.localizedName()?.to_string();
                Some(App {
                    id: app
                        .bundleIdentifier()
                        .map_or_else(|| name.clone(), |id| id.to_string()),
                    name,
                    is_front: Some(Some(app.processIdentifier()) == front),
                })
            })
            .collect()
    }))
}

#[cfg(target_os = "linux")]
fn all() -> io::Result<Vec<App>> {
    let known = on_linux::Known::read();
    // X11 is there on Wayland, too, and knows only the apps that are still made for it
    if env::var_os("WAYLAND_DISPLAY").is_some() {
        Ok(on_linux::started(&known))
    } else {
        on_linux::shown(&known).map_err(io::Error::other)
    }
}

#[cfg(test)]
mod tests;
