//! For what the macros write. It may change in any version.
pub use serde;
#[cfg(not(feature = "page"))]
pub use {
    crate::function::{Asked, Fallible, Function, Shape, Value, perhaps, sure, takes},
    inventory, ts_rs,
};

#[cfg(feature = "page")]
pub use crate::web::{Arguments, ask, on, perhaps, sure};
