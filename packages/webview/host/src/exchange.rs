//! What goes between this app and the others on the computer.
pub mod clipboard;
#[cfg(target_os = "linux")]
pub mod drag;
pub mod dropped;
pub mod paste;
