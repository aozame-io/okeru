//! What one window sends to another, such as a tab with all that was written in it. Whoever has sent it is told only once the page there
//! has it, and keeps its own until then: nothing is lost when that page fails, or its window closes too soon.
use std::io::{Error, ErrorKind};
use std::mem;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use crate::app::locked::locked;
use crate::files::Handle;
use crate::host::answer::{Answer, failed, json};
use crate::names::{Failure, Sent};

/// A page that has not asked for it after this long does not take anything.
pub const WAITS: Duration = Duration::from_secs(30);

/// Tells the one who has sent it.
type Tell = Box<dyn FnOnce(Answer) + Send>;

struct Letter {
    number: u64,
    text: Sent,
    files: Vec<Handle>,
    /// The page has it in its hands, and has not said yet that all went well.
    is_out: bool,
    tell: Tell,
}

/// What the page is to get.
pub struct Handed {
    pub number: u64,
    pub text: String,
    pub files: Vec<Handle>,
}

/// What has come for one window, the oldest first.
#[derive(Default)]
pub struct Mail(Mutex<Vec<Letter>>);

impl Mail {
    fn all(&self) -> MutexGuard<'_, Vec<Letter>> {
        locked(&self.0)
    }

    /// Gives the number, by which `late` finds it.
    pub fn put(
        &self,
        text: Sent,
        files: Vec<Handle>,
        tell: impl FnOnce(Answer) + Send + 'static,
    ) -> u64 {
        static NUMBER: AtomicU64 = AtomicU64::new(0);
        let number = NUMBER.fetch_add(1, Ordering::Relaxed);
        self.all().push(Letter {
            number,
            text,
            files,
            is_out: false,
            tell: Box::new(tell),
        });
        number
    }

    /// The page takes one at a time. One that is still out was given to a page that has been loaded again since, so it comes once more.
    pub fn hand(&self) -> Option<Handed> {
        let mut all = self.all();
        let first = all.first_mut()?;
        first.is_out = true;
        Some(Handed {
            number: first.number,
            text: first.text.as_ref().to_owned(),
            files: first.files.clone(),
        })
    }

    fn take(&self, fits: impl Fn(&Letter) -> bool) -> Option<Letter> {
        let mut all = self.all();
        let at = all.iter().position(fits)?;
        Some(all.remove(at))
    }

    /// The page has done what it does with it, or has said why it could not.
    pub fn done(&self, number: u64, failure: Option<Failure>) {
        if let Some(letter) = self.take(|one| one.number == number) {
            (letter.tell)(match failure {
                None => json(&()),
                Some(why) => failed(&Error::other(why.as_ref().to_owned())),
            });
        }
    }

    /// Nobody has asked for it. From now on nobody can, so that it is not in both windows in the end.
    pub fn late(&self, number: u64) {
        if let Some(letter) = self.take(|one| one.number == number && !one.is_out) {
            let why = "the page of that window does not take what is sent: call onSent() in it";
            (letter.tell)(failed(&Error::new(ErrorKind::TimedOut, why)));
        }
    }

    /// The window is gone.
    pub fn refuse(&self) {
        let all = mem::take(&mut *self.all());
        for letter in all {
            (letter.tell)(gone());
        }
    }
}

pub fn gone() -> Answer {
    failed(&Error::new(ErrorKind::NotFound, "that window has closed"))
}

#[cfg(test)]
mod tests;
