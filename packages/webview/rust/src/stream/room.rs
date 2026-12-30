//! How much may be on its way.
use std::io;
use std::sync::{Condvar, Mutex, PoisonError};

use crate::wire::ROOM;

/// How much may still be sent.
#[derive(Debug)]
pub struct Room {
    state: Mutex<(isize, bool)>,
    changed: Condvar,
}
impl Default for Room {
    fn default() -> Self {
        Self {
            state: Mutex::new((ROOM.cast_signed(), false)),
            changed: Condvar::new(),
        }
    }
}
impl Room {
    pub fn taken(&self, bytes: usize) {
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.0 = state.0.saturating_add(bytes.cast_signed());
        self.changed.notify_all();
    }
    /// Nobody reads it any more.
    pub fn close(&self) {
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.1 = true;
        self.changed.notify_all();
    }
    pub(super) fn wait_for(&self, bytes: usize) -> io::Result<()> {
        let state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        let mut state = self
            .changed
            .wait_while(state, |(room, is_over)| *room <= 0 && !*is_over)
            .unwrap_or_else(PoisonError::into_inner);
        if state.1 {
            return Err(io::Error::new(
                io::ErrorKind::BrokenPipe,
                "the page does not read it any more",
            ));
        }
        state.0 -= bytes.cast_signed();
        Ok(())
    }
}
