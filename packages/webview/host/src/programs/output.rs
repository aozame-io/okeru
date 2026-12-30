//! What a program writes, until the page takes it. The page asks for the next part and gets it once there is one. A page that does not
//! ask holds the program up, as a slow terminal does, so that nothing grows without an end.
use std::mem;
use std::sync::{Condvar, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use crate::app::locked::locked;

/// From this many bytes on the program has to wait.
const MOST: usize = 1 << 20;
/// A program has ended, and nothing has come for so long: whoever still holds its output was left behind on purpose, such as a server.
const QUIET: Duration = Duration::from_secs(1);

/// Gets the next part, or an empty one when there will be no more.
pub type Then = Box<dyn FnOnce(Vec<u8>) + Send>;

#[derive(Default)]
struct Inside {
    bytes: Vec<u8>,
    waits: Option<Then>,
    has_ended: bool,
    /// The page has come to know of the end.
    is_told: bool,
    /// Grows with each part that comes and with each that is taken: whoever waited for room needs a moment to put the next one in.
    moves: u64,
}

#[derive(Default)]
pub struct Said {
    inside: Mutex<Inside>,
    changed: Condvar,
}

impl Said {
    fn inside(&self) -> MutexGuard<'_, Inside> {
        locked(&self.inside)
    }

    /// Waits while there is too much. `false` once nobody wants any more.
    pub fn push(&self, bytes: &[u8]) -> bool {
        let inside = self.inside();
        let mut inside = self
            .changed
            .wait_while(inside, |one| one.bytes.len() >= MOST && !one.has_ended)
            .unwrap_or_else(PoisonError::into_inner);
        if inside.has_ended {
            return false;
        }
        inside.moves += 1;
        if let Some(then) = inside.waits.take() {
            drop(inside);
            then(bytes.to_vec());
        } else {
            inside.bytes.extend_from_slice(bytes);
        }
        true
    }

    pub fn take(&self, then: Then) {
        let mut inside = self.inside();
        if !inside.bytes.is_empty() {
            let bytes = mem::take(&mut inside.bytes);
            inside.moves += 1;
            drop(inside);
            self.changed.notify_all();
            then(bytes);
        } else if inside.has_ended {
            inside.is_told = true;
            drop(inside);
            then(vec![]);
        } else {
            // The page asks for one part after the other, so there is none before
            let before = inside.waits.replace(then);
            drop(inside);
            if let Some(before) = before {
                before(vec![]);
            }
        }
    }

    /// What is there already can still be taken.
    pub fn end(&self) {
        let mut inside = self.inside();
        inside.has_ended = true;
        let waits = inside.waits.take();
        inside.is_told |= waits.is_some();
        drop(inside);
        self.changed.notify_all();
        if let Some(then) = waits {
            then(vec![]);
        }
    }

    /// Nobody will take it.
    pub fn forget(&self) {
        self.end();
        self.inside().bytes = vec![];
    }

    pub fn has_ended(&self) -> bool {
        self.inside().has_ended
    }

    /// Nothing will come any more, and nothing is left.
    pub fn is_empty(&self) -> bool {
        let inside = self.inside();
        inside.has_ended && inside.bytes.is_empty()
    }

    pub fn is_told(&self) -> bool {
        self.inside().is_told
    }

    /// The program has ended. This waits until all that it wrote is here, and ends it. While there is room nobody waits to put more in, so
    /// a page that never takes any of it holds nothing up.
    pub fn settle(&self) {
        let mut inside = self.inside();
        while !inside.has_ended {
            let moves = inside.moves;
            let (after, _) = self
                .changed
                .wait_timeout_while(inside, QUIET, |one| !one.has_ended)
                .unwrap_or_else(PoisonError::into_inner);
            inside = after;
            if inside.moves == moves && inside.bytes.len() < MOST {
                break;
            }
        }
        drop(inside);
        self.end();
    }
}

#[cfg(test)]
mod tests;
