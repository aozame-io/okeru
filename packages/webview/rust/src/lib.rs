//! Functions in Rust that the page of an okeru app calls as if they were its own, and functions of the page that Rust calls.
//!
//! ```no_run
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
mod function;
mod pack;
mod page;
mod run;
mod standard;
mod stream;
mod value;
mod wire;

pub use okeru_macros::{function, page, value};
pub use page::Page;
pub use run::run;
pub use stream::{Sink, Stream};
pub use value::{Bytes, File};

pub type Error = Box<dyn std::error::Error + Send + Sync>;
/// What a function gives that may fail. `?` takes the error of any library, and the page gets its text.
pub type Result<T, E = Error> = std::result::Result<T, E>;

/// For what the macros write. It may change in any version.
#[doc(hidden)]
pub mod __ {
    pub use crate::function::{Asked, Fallible, Function, Shape, perhaps, sure, takes};
    pub use inventory;
    pub use serde;
    pub use ts_rs;
}
