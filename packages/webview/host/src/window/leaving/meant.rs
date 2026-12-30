//! Whether the person has clicked, for each window that a page wants to open.
use std::collections::VecDeque;
use std::sync::{Arc, Mutex, MutexGuard};

use crate::app::locked::locked;

/// Whether each of the windows that the web view asks for is meant so, in the order in which it asks.
#[derive(Clone, Default)]
pub struct Meant(Arc<Mutex<VecDeque<bool>>>);

impl Meant {
    pub(super) fn all(&self) -> MutexGuard<'_, VecDeque<bool>> {
        locked(&self.0)
    }

    /// For the one that wry tells of now. It does so only after everybody has heard of it, so `guard` was first.
    pub fn next(&self) -> bool {
        self.all().pop_front().unwrap_or(false)
    }
}
