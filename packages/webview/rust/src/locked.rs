//! What several threads use, one at a time.
use std::sync::{Mutex, MutexGuard, PoisonError};

/// The one that holds it, until it is dropped. When a thread has panicked with it, what it left is still taken: a window that goes on is
/// better than one that ends too.
#[expect(clippy::disallowed_methods, reason = "this is the one place for it")]
pub fn locked<T: ?Sized>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}
