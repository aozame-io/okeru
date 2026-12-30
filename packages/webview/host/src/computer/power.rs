//! The battery, and when the computer goes to sleep and wakes up again.
#[cfg(target_os = "macos")]
#[path = "power/macos.rs"]
mod system;
#[cfg(windows)]
#[path = "power/windows.rs"]
mod system;
#[cfg(target_os = "linux")]
#[path = "power/linux.rs"]
mod system;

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

#[cfg(test)]
#[cfg(target_os = "linux")]
mod tests;
