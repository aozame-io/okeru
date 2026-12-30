//! Keeps the computer awake while the app works. Each system ends it by itself when the app is gone, also after a crash.
#[cfg(target_os = "macos")]
#[path = "awake/macos.rs"]
mod system;
#[cfg(windows)]
#[path = "awake/windows.rs"]
mod system;
#[cfg(target_os = "linux")]
#[path = "awake/linux.rs"]
mod system;

use serde::Deserialize;
/// Lasts until it is dropped.
pub use system::Held;

use crate::names::AppName;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Awake {
    /// The computer goes on, and the screen may go off.
    System,
    /// The screen stays on, and so does the computer.
    Screen,
}
