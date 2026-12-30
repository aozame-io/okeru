//! Whether the person is being asked something, for Windows would take the page for one that hangs.
use std::sync::atomic::{AtomicUsize, Ordering};

/// How many questions to the person, such as `confirm`, the page waits for. It does nothing else in the meantime, and does not hang.
#[derive(Default)]
pub struct Stands(AtomicUsize);

impl Stands {
    pub fn begin(&self) {
        self.0.fetch_add(1, Ordering::Relaxed);
    }

    pub fn end(&self) {
        self.0.fetch_sub(1, Ordering::Relaxed);
    }

    pub fn is_there(&self) -> bool {
        self.0.load(Ordering::Relaxed) > 0
    }
}
