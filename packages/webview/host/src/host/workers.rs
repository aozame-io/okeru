//! A few threads that stay. A page asks for many small files at once, and to begin a thread for each takes longer than the file.
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, LazyLock, Mutex};
use std::thread;

use crate::app::locked::locked;

type Task = Box<dyn FnOnce() + Send>;
/// Slow ones, such as a large file, must not hold the others up.
const COUNT: usize = 8;

fn next(tasks: &Mutex<Receiver<Task>>) -> Option<Task> {
    let tasks = locked(tasks);
    tasks.recv().ok()
}

pub(super) fn begin() -> Sender<Task> {
    let (give, take) = channel::<Task>();
    let take = Arc::new(Mutex::new(take));
    for _ in 0..COUNT {
        let take = Arc::clone(&take);
        thread::spawn(move || {
            while let Some(task) = next(&take) {
                // One that fails must not take the thread with it: the page would wait for ever once all are gone
                let _ = catch_unwind(AssertUnwindSafe(task));
            }
        });
    }
    give
}

pub fn run(task: impl FnOnce() + Send + 'static) {
    static TASKS: LazyLock<Sender<Task>> = LazyLock::new(begin);
    // The threads never go, so there is always one to take it
    let _ = TASKS.send(Box::new(task));
}

#[cfg(test)]
mod tests;
