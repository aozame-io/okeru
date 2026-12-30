//! For how long nobody has touched the computer. Only that: not what was touched, and not in which app.
#[cfg(target_os = "linux")]
use std::env;
#[cfg(windows)]
use std::io;
use std::io::Result;
#[cfg(target_os = "linux")]
use std::io::{Error, ErrorKind};
#[cfg(target_os = "linux")]
use std::time::Duration;

/// In seconds, over all apps.
#[cfg(target_os = "macos")]
#[expect(clippy::unnecessary_wraps, reason = "on the others it can fail")]
pub fn seconds() -> Result<f64> {
    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state: i32, kind: u32) -> f64;
    }
    /// `kCGEventSourceStateCombinedSessionState`: the hands of the person, and programs that stand in for them.
    const SESSION: i32 = 0;
    /// `kCGAnyInputEventType`
    const ANY: u32 = u32::MAX;
    // SAFETY: it takes two numbers and gives one
    Ok(unsafe { CGEventSourceSecondsSinceLastEventType(SESSION, ANY) })
}

#[cfg(windows)]
pub fn seconds() -> Result<f64> {
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut last = LASTINPUTINFO {
        cbSize: u32::try_from(size_of::<LASTINPUTINFO>()).map_err(io::Error::other)?,
        dwTime: 0,
    };
    // SAFETY: there is room for what Windows writes, and `cbSize` says how much
    let now = unsafe {
        GetLastInputInfo(&raw mut last)
            .ok()
            .map_err(|error| io::Error::other(error.message()))?;
        GetTickCount()
    };
    // Both begin again at 0 after 49 days
    Ok(f64::from(now.wrapping_sub(last.dwTime)) / 1000.0)
}

/// GNOME says it on Wayland too. Else it is asked of X11, which knows it only when it is not Wayland that has the keys and the mouse.
#[cfg(target_os = "linux")]
pub fn seconds() -> Result<f64> {
    let found = in_gnome().or_else(|| {
        let is_wayland = env::var_os("WAYLAND_DISPLAY").is_some();
        if is_wayland { None } else { on_x11() }
    });
    let nobody = || Error::new(ErrorKind::Unsupported, "nothing on this desktop says it");
    found.ok_or_else(nobody)
}

#[cfg(target_os = "linux")]
fn in_gnome() -> Option<f64> {
    use gtk::gio::{BusType, Cancellable, DBusCallFlags, bus_get_sync};
    let bus = bus_get_sync(BusType::Session, Cancellable::NONE).ok()?;
    let said = bus.call_sync(
        Some("org.gnome.Mutter.IdleMonitor"),
        "/org/gnome/Mutter/IdleMonitor/Core",
        "org.gnome.Mutter.IdleMonitor",
        "GetIdletime",
        None,
        None,
        DBusCallFlags::NO_AUTO_START,
        5000,
        Cancellable::NONE,
    );
    let (milliseconds,) = said.ok()?.get::<(u64,)>()?;
    Some(Duration::from_millis(milliseconds).as_secs_f64())
}

#[cfg(target_os = "linux")]
fn on_x11() -> Option<f64> {
    use x11rb::connection::Connection as _;
    use x11rb::protocol::screensaver::ConnectionExt as _;
    let (display, screen) = x11rb::connect(None).ok()?;
    let root = display.setup().roots.get(screen)?.root;
    let said = display.screensaver_query_info(root).ok()?.reply().ok()?;
    Some(f64::from(said.ms_since_user_input) / 1000.0)
}
