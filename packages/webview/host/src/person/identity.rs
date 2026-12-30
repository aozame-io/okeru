//! Whether the person at the computer is the one it belongs to: Touch ID, Windows Hello, or what the system takes in their place (the
//! password of the Mac, the PIN of Windows). The system asks and looks. Neither the page nor this program gets a finger, a face or a
//! password, only the answer.
#[cfg(target_os = "linux")]
#[path = "identity/linux.rs"]
mod asks;
#[cfg(target_os = "macos")]
#[path = "identity/macos.rs"]
mod asks;
#[cfg(windows)]
#[path = "identity/windows.rs"]
mod asks;

#[cfg(target_os = "macos")]
pub use asks::is_refused;
pub use asks::{can, verify};
use serde::{Deserialize, Serialize};
use tao::window::Window;

use crate::names::Reason;

#[derive(Deserialize)]
pub struct Verify {
    pub reason: Reason,
}

/// The same words as `VERDICTS` in `src/page/given.ts`. Whatever is not clear is never `Verified`.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(
    target_os = "linux",
    expect(dead_code, reason = "there it is always the last one")
)]
pub enum Verdict {
    Verified,
    /// The person did not want to, or was not known.
    Refused,
    /// This computer cannot ask, or nothing is set up.
    Unavailable,
}
