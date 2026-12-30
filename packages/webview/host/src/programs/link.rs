//! Between the pages and a helper that is written with the crate `okeru` (`rust/`). Both speak in frames, in both directions, and the
//! window hands them on without a look at the values. It says which page a frame is from, and where the files are that the person has
//! given: a page can write neither.
//!
//! A page sends each frame on its own (`src/page/link.ts`), several at once, so they are put in order here. It asks for what comes the
//! other way, and gets all that is there. Who sends more than the other side takes has to wait there, so nothing piles up here.
mod one;
mod parts;
mod program;
use std::collections::HashMap;
use std::io;
use std::path::PathBuf;
use std::str::FromStr;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

pub use one::{Give, closed};
use one::{Gone, Link, bytes};
pub use parts::checked;
use parts::{FIRST, framed};
use program::Running;
use serde::Serialize;

use crate::host::answer::failed;
use crate::programs::helper;

/// Of a page that is open. When it is loaded again, it is another one.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq, Serialize)]
pub struct LinkNumber(u32);
impl FromStr for LinkNumber {
    type Err = String;
    fn from_str(text: &str) -> Result<Self, String> {
        text.parse().map(Self).map_err(|_| "no number".into())
    }
}
/// Which of the frames of a page it is.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub struct Turn(u32);
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Asked {
    /// The page has begun.
    Open,
    Send(LinkNumber, Turn),
    /// The same, and the answer is the next that there is for the page. A call is mostly answered with it.
    Call(LinkNumber, Turn),
    More(LinkNumber),
}
impl Asked {
    pub fn read(name: &str, number: &str) -> Result<Self, String> {
        match name {
            "linkopen" => Ok(Self::Open),
            "linkmore" => number.parse().map(Self::More),
            "linksend" | "linkcall" => {
                let (link, turn) = number.split_once('-').ok_or("no turn")?;
                let turn = Turn(turn.parse().map_err(|_| "no turn")?);
                let link = link.parse()?;
                Ok(match name {
                    "linkcall" => Self::Call(link, turn),
                    _ => Self::Send(link, turn),
                })
            }
            _ => Err(format!("{name} is not known")),
        }
    }
}

// ---- Frames, as `rust/src/wire.rs` and `src/page/link.ts` have them

/// What the page gets at once, unless a single frame is longer.
const MOST: usize = 4 * 1024 * 1024;
/// How many questions of the page wait here. Any more get an empty answer.
const WAITING: usize = 32;

/// How many bytes may wait here for one page, or because of it. One that hears nothing any more would fill the memory of all windows.
const MOST_HELD: usize = if cfg!(test) { 1 } else { 512 } * 1024 * 1024;

// ---- The pages

fn locked<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

#[derive(Default)]
struct All {
    last: u32,
    links: HashMap<LinkNumber, Arc<Mutex<Link>>>,
}
/// The helper, and the pages of all windows. It begins when a page needs it first, and stays.
///
/// Whoever holds a [`Link`] may take `running`, and never the other way round.
pub struct Links {
    path: PathBuf,
    begun: Mutex<u64>,
    running: Mutex<Option<Running>>,
    all: Mutex<All>,
    /// The program may be replaced while the app is open (`src/renew.ts`).
    is_dev: bool,
    /// Whether it is written down why the helper ends.
    is_logged: bool,
}
impl Links {
    pub fn new(path: PathBuf, is_dev: bool, is_logged: bool) -> Self {
        Self {
            path,
            is_dev,
            is_logged,
            begun: Mutex::default(),
            running: Mutex::default(),
            all: Mutex::default(),
        }
    }
    fn link(&self, number: LinkNumber) -> Option<Arc<Mutex<Link>>> {
        locked(&self.all).links.get(&number).cloned()
    }
    /// For a page that has just begun.
    pub fn open(&self) -> LinkNumber {
        let mut all = locked(&self.all);
        all.last += 1;
        let number = LinkNumber(all.last);
        all.links.insert(number, Arc::default());
        number
    }
    /// The page is gone. What the helper does for it, it may leave.
    pub fn close(&self, number: LinkNumber) {
        let Some(link) = locked(&self.all).links.remove(&number) else {
            return;
        };
        let mut link = locked(&link);
        link.is_closed = true;
        link.waits.clear();
        link.early.clear();
        let asked = std::mem::take(&mut link.asked);
        let called = std::mem::take(&mut link.called);
        for give in asked.into_iter().chain(called) {
            give(closed());
        }
        let running = locked(&self.running);
        if let (Some(running), Some((told, _))) = (&*running, link.told)
            && running.number == told
            && let Ok(frame) = framed(number, &Gone {}, &[])
        {
            // When it has ended, it needs no word of this
            running.unread.fetch_add(frame.len(), Ordering::Relaxed);
            let _ = running.frames.send(frame);
        }
    }
    pub fn more(&self, number: LinkNumber, give: Give) {
        let Some(link) = self.link(number) else {
            return give(closed());
        };
        let mut link = locked(&link);
        if link.is_closed {
            return give(closed());
        }
        link.wait(give, false);
    }
    pub fn send(
        self: &Arc<Self>,
        number: LinkNumber,
        Turn(turn): Turn,
        frame: io::Result<Vec<u8>>,
        is_call: bool,
        give: Give,
    ) {
        let Some(link) = self.link(number) else {
            return give(closed());
        };
        // The others after a wrong one still have their turn
        let (frame, wrong) = match frame {
            Ok(frame) => (Some(frame), None),
            Err(error) => (None, Some(error)),
        };
        let mut link = locked(&link);
        if self.is_full() {
            drop(link);
            self.close(number);
            return give(closed());
        }
        if link.is_closed || turn < link.next || link.early.contains_key(&turn) {
            return give(closed());
        }
        link.held += FIRST + frame.as_ref().map_or(0, Vec::len);
        link.early.insert(turn, frame);
        while let Some(frame) = {
            let next = link.next;
            link.early.remove(&next)
        } {
            let turn = link.next;
            link.next += 1;
            link.held -= FIRST + frame.as_ref().map_or(0, Vec::len);
            if let Some(frame) = frame
                && let Err(error) = self.hand(number, &mut link, turn, frame)
            {
                // It may not be the one that was asked with this
                link.end(number, turn, &error);
            }
        }
        match wrong {
            Some(error) => give(failed(&error)),
            None if is_call => link.wait(give, true),
            None => give(bytes(vec![])),
        }
        if link.held > MOST_HELD {
            drop(link);
            self.close(number);
        }
    }
    fn hand(
        self: &Arc<Self>,
        number: LinkNumber,
        link: &mut Link,
        turn: u32,
        frame: Vec<u8>,
    ) -> io::Result<()> {
        let mut running = locked(&self.running);
        if self.is_dev
            && running
                .as_ref()
                .is_some_and(|one| self.written().is_some_and(|now| one.written != Some(now)))
        {
            // Its input ends with this, and the new one begins
            *running = None;
        }
        let one = match &mut *running {
            Some(one) => one,
            none => none.insert(self.begin()?),
        };
        if let Some((told, until)) = link.told
            && told != one.number
        {
            // `ended` is about to say it. The page is to hear it before anything of the new one
            link.end(number, until, &helper::ended());
        }
        link.told = Some((one.number, turn));
        // When nobody takes it any more, `ended` tells the page
        one.unread.fetch_add(frame.len(), Ordering::Relaxed);
        let _ = one.frames.send(frame);
        Ok(())
    }
    /// It has not read for so long that no page may give it more.
    fn is_full(&self) -> bool {
        locked(&self.running)
            .as_ref()
            .is_some_and(|one| one.unread.load(Ordering::Relaxed) > MOST_HELD)
    }
}
/// For a window: the page that it shows now.
#[derive(Default)]
pub struct Linked(Mutex<Option<LinkNumber>>);
impl Linked {
    /// The page before is gone.
    pub fn open(&self, links: &Links) -> LinkNumber {
        let number = links.open();
        let before = locked(&self.0).replace(number);
        if let Some(before) = before {
            links.close(before);
        }
        number
    }
    pub fn close(&self, links: &Links) {
        let number = locked(&self.0).take();
        if let Some(number) = number {
            links.close(number);
        }
    }
    /// A page says which one it is, and may be wrong.
    pub fn is(&self, number: LinkNumber) -> bool {
        *locked(&self.0) == Some(number)
    }
}

#[cfg(test)]
#[cfg(unix)]
mod tests;
