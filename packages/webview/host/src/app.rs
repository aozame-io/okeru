//! The app itself: what is known of it, how it begins and ends, and how it becomes a newer version.
pub mod about;
pub mod allowed;
pub mod command;
pub mod languages;
pub mod launch;
pub mod locked;
pub mod log;
pub mod login;
#[cfg(target_os = "macos")]
pub mod quit;
#[cfg(not(target_os = "macos"))]
pub mod single;
#[cfg(windows)]
pub mod store;
pub mod texts;
pub mod threads;
pub mod update;
