//! Opens the page of the system's settings where the person allows something. There are only these few, by the word that the app has said
//! that it uses (`--allow`), so that the page of the app cannot open any other address.
use crate::app::allowed::What;
use crate::names::AppId;

/// The settings of macOS 11 and 12 have these names, and the newer ones still know them.
#[cfg(target_os = "macos")]
macro_rules! private {
    ($name:literal) => {
        concat!(
            "x-apple.systempreferences:com.apple.preference.security?Privacy_",
            $name
        )
    };
}
#[cfg(target_os = "macos")]
pub const PASTE: &str = private!("Accessibility");

#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn sysctlbyname(
        name: *const std::ffi::c_char,
        old: *mut u8,
        length: *mut usize,
        new: *const u8,
        size: usize,
    ) -> i32;
}
/// The version of what a Mac is built on, which counts as macOS does: 26.3 is that of macOS 27.3. An app may be told an older version of
/// macOS itself, by how it was made.
#[cfg(target_os = "macos")]
pub fn darwin() -> (u32, u32) {
    let mut text = [0_u8; 64];
    let mut length = text.len();
    // SAFETY: it writes no more than there is room for, and says how much it was.
    unsafe {
        sysctlbyname(
            c"kern.osrelease".as_ptr(),
            text.as_mut_ptr(),
            &raw mut length,
            std::ptr::null(),
            0,
        );
    }
    version(&String::from_utf8_lossy(&text))
}
#[cfg(any(target_os = "macos", test))]
fn version(text: &str) -> (u32, u32) {
    let mut parts = text
        .split(|letter: char| !letter.is_ascii_digit())
        .map(|part| part.parse().unwrap_or(0));
    let mut next = || parts.next().unwrap_or(0);
    (next(), next())
}
/// Whether keys for other apps have a place of their own in the settings, where the person has to add the app by hand.
#[cfg(target_os = "macos")]
pub fn is_split() -> bool {
    darwin() >= (26, 3)
}

#[cfg(target_os = "macos")]
fn address(what: What, id: &AppId) -> Option<String> {
    let address = match what {
        What::Bluetooth => private!("Bluetooth"),
        What::Camera => private!("Camera"),
        What::Login if darwin().0 < 22 => {
            "x-apple.systempreferences:com.apple.preferences.users?startupItemsPref"
        }
        What::Login => "x-apple.systempreferences:com.apple.LoginItems-Settings.extension",
        What::Microphone => private!("Microphone"),
        What::Network => private!("LocalNetwork"),
        // Those of this app
        What::Notifications => {
            return Some(format!(
                "x-apple.systempreferences:com.apple.preference.notifications?id={}",
                id.as_str()
            ));
        }
        What::Paste => PASTE,
        What::Screen => private!("ScreenCapture"),
        // The web view of a Mac has no place to give, and the person is asked for none of the others
        What::AnyCommand
        | What::Badge
        | What::Awake
        | What::Apps
        | What::Clipboard
        | What::Files
        | What::Identity
        | What::Idle
        | What::Device
        | What::Load
        | What::Location
        | What::Power
        | What::Secrets
        | What::Shortcuts
        | What::Top
        | What::Threads
        | What::Transparent
        | What::Tray
        | What::Usb => return None,
    };
    Some(address.to_owned())
}
#[cfg(windows)]
fn address(what: What, _: &AppId) -> Option<String> {
    let page = match what {
        What::Camera => "privacy-webcam",
        What::Location => "privacy-location",
        What::Login => "startupapps",
        What::Microphone => "privacy-microphone",
        What::Notifications => "notifications",
        // Windows asks nobody for the others
        What::AnyCommand
        | What::Badge
        | What::Awake
        | What::Apps
        | What::Bluetooth
        | What::Clipboard
        | What::Files
        | What::Identity
        | What::Idle
        | What::Device
        | What::Load
        | What::Network
        | What::Paste
        | What::Power
        | What::Screen
        | What::Secrets
        | What::Shortcuts
        | What::Top
        | What::Threads
        | What::Transparent
        | What::Tray
        | What::Usb => return None,
    };
    Some(format!("ms-settings:{page}"))
}
/// Each desktop has its own settings, and most ask nobody for any of this.
#[cfg(target_os = "linux")]
fn address(_: What, _: &AppId) -> Option<String> {
    None
}

/// Whether there is such a page.
pub fn show(what: What, id: &AppId) -> bool {
    let address = address(what, id);
    if let Some(address) = &address {
        open(address);
    }
    address.is_some()
}
pub fn open(address: &str) {
    crate::window::system::open(address);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_is_read() {
        assert_eq!(version("26.3.0\0\0"), (26, 3));
        assert_eq!(version("24"), (24, 0));
        assert_eq!(version(""), (0, 0));
    }

    #[test]
    fn only_what_the_person_is_asked_for_has_a_page() {
        let id = AppId::try_from(String::from("io.example.app")).unwrap();
        assert!(address(What::Tray, &id).is_none());
        assert_eq!(
            address(What::Camera, &id).is_some(),
            !cfg!(target_os = "linux")
        );
        assert_eq!(
            address(What::Paste, &id).is_some(),
            cfg!(target_os = "macos")
        );
    }
}
