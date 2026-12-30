//! What a program writes, until the page takes it. The page asks for the next part and gets it once there is one. A page that does not
//! ask holds the program up, as a slow terminal does, so that nothing grows without an end.
use std::sync::{Condvar, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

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
        self.inside.lock().unwrap_or_else(PoisonError::into_inner)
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
            let bytes = std::mem::take(&mut inside.bytes);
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
mod tests {
    use std::sync::Arc;
    use std::sync::mpsc::channel;
    use std::thread;

    use super::*;

    fn next(said: &Said) -> Vec<u8> {
        let (give, take) = channel();
        said.take(Box::new(move |bytes| give.send(bytes).unwrap()));
        take.recv().unwrap()
    }

    #[test]
    fn what_was_said_comes_in_order_and_then_the_end() {
        let said = Said::default();
        assert!(said.push(b"a") && said.push(b"b"));
        said.end();
        assert!(!said.push(b"c") && !said.is_told());
        assert_eq!((next(&said), next(&said)), (b"ab".to_vec(), vec![]));
        assert!(said.is_told());
    }

    #[test]
    fn one_who_waits_gets_the_next_part() {
        let said = Arc::new(Said::default());
        let (give, take) = channel();
        said.take(Box::new(move |bytes| give.send(bytes).unwrap()));
        assert!(said.push(b"a"));
        assert_eq!(take.recv().unwrap(), b"a");
    }

    #[test]
    fn a_program_that_never_stops_is_held_up() {
        let said = Arc::new(Said::default());
        let into = said.clone();
        let writer = thread::spawn(move || {
            let part = vec![0; 64 * 1024];
            let mut parts = 0;
            while into.push(&part) {
                parts += 1;
            }
            parts
        });
        thread::sleep(Duration::from_millis(200));
        assert_eq!(said.inside().bytes.len(), MOST);
        next(&said);
        thread::sleep(Duration::from_millis(200));
        assert_eq!(said.inside().bytes.len(), MOST);
        said.forget();
        assert_eq!(writer.join().unwrap(), 2 * MOST / (64 * 1024));
    }

    #[test]
    fn all_is_kept_for_a_page_that_is_slow_after_the_end() {
        let said = Arc::new(Said::default());
        let all = vec![7; MOST];
        said.push(&all);
        let settles = said.clone();
        let settling = thread::spawn(move || settles.settle());
        thread::sleep(QUIET * 2);
        assert!(!said.has_ended());
        assert_eq!(next(&said), all);
        said.push(b"late");
        settling.join().unwrap();
        assert_eq!(next(&said), b"late");
        assert_eq!(next(&said), b"");
    }
}
