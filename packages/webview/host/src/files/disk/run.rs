//! Where the work is done, so that no window waits for a disk.
use std::sync::atomic::{AtomicUsize, Ordering};
use std::thread;

use crate::host::workers;

/// More threads than these are not made, however much the page asks for at once.
const THREADS: usize = 32;

/// In a thread of its own: a large folder must not hold up what the page asks besides.
pub fn run(task: impl FnOnce() + Send + 'static) {
    static RUNNING: AtomicUsize = AtomicUsize::new(0);
    struct Place;
    impl Drop for Place {
        fn drop(&mut self) {
            RUNNING.fetch_sub(1, Ordering::Relaxed);
        }
    }
    let place = Place;
    if RUNNING.fetch_add(1, Ordering::Relaxed) < THREADS {
        thread::spawn(move || {
            let _place = place;
            task();
        });
    } else {
        drop(place);
        workers::run(task);
    }
}
