//! Functions in Rust that the page of an okeru app calls as if they were its own, and functions of the page that Rust calls.
//!
//! ```ignore
//! use okeru::{Bytes, File, Page, Result};
//!
//! /// Called from the page as `await resize(file, 300)`.
//! #[okeru::function]
//! fn resize(image: File, width: u32) -> Result<Bytes> {
//!     let bytes = std::fs::read(&image)?;
//!     Ok(bytes[..width as usize].to_vec().into())
//! }
//!
//! /// The page has this one: `onConfirm((text) => window.confirm(text))`.
//! #[okeru::page]
//! fn confirm(text: String) -> bool;
//!
//! #[okeru::function]
//! fn empty(folder: File, page: Page) -> Result<()> {
//!     if confirm(&page, "Really?".into())? {
//!         std::fs::remove_dir_all(&folder)?;
//!     }
//!     Ok(())
//! }
//!
//! fn main() {
//!     okeru::run()
//! }
//! ```
//!
//! The Rust of the page (the crates in `wasm` of okeru.config.ts) uses this crate, too, with `features = ["page"]`. It needs no
//! TypeScript in between:
//!
//! ```ignore
//! /// That of the helper: `resize(file, 300).await?`.
//! #[okeru::helper]
//! fn resize(image: File, width: u32) -> Bytes;
//!
//! /// The helper asks this one with `confirm(&page, text)`.
//! #[okeru::function]
//! async fn confirm(text: String) -> bool {
//!     ask_the_person(&text).await
//! }
//! ```
mod bytes;
#[cfg(not(feature = "page"))]
mod file;
#[cfg(not(feature = "page"))]
mod function;
#[cfg(not(feature = "page"))]
mod pack;
#[cfg(not(feature = "page"))]
mod page;
#[cfg(not(feature = "page"))]
mod run;
#[cfg(not(feature = "page"))]
mod standard;
#[cfg(not(feature = "page"))]
mod stream;
#[cfg(feature = "page")]
mod web;
#[cfg(not(feature = "page"))]
mod wire;

pub use bytes::Bytes;
pub use okeru_macros::{function, helper, page, value};
#[cfg(feature = "page")]
pub use web::{File, Sink, Stream};
#[cfg(not(feature = "page"))]
pub use {
    file::File,
    page::Page,
    run::run,
    stream::{Sink, Stream},
};

/// What went wrong, of any library.
pub type Error = Box<dyn std::error::Error + Send + Sync>;
/// What a function gives that may fail. `?` takes the error of any library, and the page gets its text.
pub type Result<T, E = Error> = std::result::Result<T, E>;

/// For what the macros write. It may change in any version.
#[doc(hidden)]
pub mod __ {
    pub use serde;
    #[cfg(not(feature = "page"))]
    pub use {
        crate::function::{Asked, Fallible, Function, Shape, Value, perhaps, sure, takes},
        inventory, ts_rs,
    };

    #[cfg(feature = "page")]
    pub use crate::web::{Arguments, ask, on, perhaps, sure};
}
