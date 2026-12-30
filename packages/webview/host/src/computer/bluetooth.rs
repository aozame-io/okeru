//! What is paired with the computer over Bluetooth, and whether it is connected now. Nothing here looks for others that are near.
#[cfg(target_os = "linux")]
#[path = "bluetooth/linux.rs"]
mod system;
#[cfg(target_os = "macos")]
#[path = "bluetooth/macos.rs"]
mod system;
#[cfg(windows)]
#[path = "bluetooth/windows.rs"]
mod system;

use std::io::Result;

use serde::{Deserialize, Serialize};

/// Its address is left out: a page could know the person again by it.
#[derive(Debug, Deserialize, Eq, Ord, PartialEq, PartialOrd, Serialize)]
pub struct Device {
    pub name: String,
    pub connected: bool,
}

/// A Mac asks the person the first time, and this waits for the answer.
pub fn list() -> Result<Vec<Device>> {
    let mut found = system::list()?;
    found.sort();
    Ok(found)
}
