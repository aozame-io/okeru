//! How a page is, as far as the window knows.
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

use serde::Serialize;

/// Why the page was loaded anew, as it is told to the page.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Why {
    Crashed,
    Frozen,
}
/// It is for the page that comes next, and not for one after that, such as when the person reloads.
#[derive(Default)]
pub struct Reloaded(Mutex<(Option<Why>, Option<Why>)>);
impl Reloaded {
    pub(super) fn next(&self, why: Why) {
        self.0.lock().unwrap_or_else(PoisonError::into_inner).0 = Some(why);
    }
    pub fn page_begins(&self) {
        let mut both = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        both.1 = both.0.take();
    }
    pub fn why(&self) -> Option<Why> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner).1
    }
}

/// A page that crashes this often in so long would do so for ever.
const MOST: usize = 3;
pub(super) const WITHIN: Duration = Duration::from_mins(5);
/// How often a page has to be silent before the person is asked. More than once: when the computer was asleep, or the window itself was
/// busy, what the page has answered may still be on the way.
const LOOKS: u8 = 2;
/// The same after the person has chosen to wait.
pub(super) const LOOKS_LATER: u8 = 6;
/// How the page of a window is.
#[derive(Default)]
pub struct Health {
    crashes: Vec<Instant>,
    /// It has not answered yet: how often it is still looked at before the person is asked.
    pub(super) silent: Option<u8>,
    /// Which turn of looking it is. One that began before the page was loaded anew says nothing.
    turn: u32,
    /// The person has the question on the screen.
    pub(super) is_asked: bool,
    /// It crashed too often, and nothing is in the window.
    pub is_gone: bool,
}
#[derive(Debug, Eq, PartialEq)]
pub(super) enum Look {
    Nothing,
    Again,
    Ask,
}
impl Health {
    /// Whether it is worth to load the page anew.
    pub(super) fn crashed(&mut self, now: Instant) -> bool {
        self.crashes
            .retain(|before| now.duration_since(*before) < WITHIN);
        self.crashes.push(now);
        self.begin();
        self.crashes.len() < MOST
    }
    /// Another page is there.
    pub(super) fn begin(&mut self) {
        self.silent = None;
        self.turn = self.turn.wrapping_add(1);
    }
    /// The turn that begins, if none goes on.
    pub(super) fn suspect(&mut self) -> Option<u32> {
        if self.silent.is_some() || self.is_asked || self.is_gone {
            return None;
        }
        Some(self.wait(LOOKS))
    }
    pub(super) fn wait(&mut self, looks: u8) -> u32 {
        self.begin();
        self.silent = Some(looks);
        self.turn
    }
    /// `stands`: it is silent because it waits for the person, such as for the answer to `confirm`.
    pub(super) fn look(&mut self, turn: u32, stands: bool) -> Look {
        match self.silent {
            Some(_) if turn != self.turn => Look::Nothing,
            Some(_) if stands => Look::Again,
            Some(left) if left > 1 => {
                self.silent = Some(left - 1);
                Look::Again
            }
            Some(_) => {
                self.is_asked = true;
                Look::Ask
            }
            None => Look::Nothing,
        }
    }
}
