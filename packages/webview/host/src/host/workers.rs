//! A few threads that stay. A page asks for many small files at once, and to begin a thread for each takes longer than the file.
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex, OnceLock, PoisonError};
use std::thread;

type Task = Box<dyn FnOnce() + Send>;
/// Slow ones, such as a large file, must not hold the others up.
const COUNT: usize = 8;

fn next(tasks: &Mutex<Receiver<Task>>) -> Option<Task> {
    let tasks = tasks.lock().unwrap_or_else(PoisonError::into_inner);
    tasks.recv().ok()
}
pub(super) fn begin() -> Sender<Task> {
    let (give, take) = channel::<Task>();
    let take = Arc::new(Mutex::new(take));
    for _ in 0..COUNT {
        let take = take.clone();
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
    static TASKS: OnceLock<Sender<Task>> = OnceLock::new();
    // The threads never go, so there is always one to take it
    let _ = TASKS.get_or_init(begin).send(Box::new(task));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn they_go_on_after_tasks_that_fail() {
        for _ in 0..COUNT * 2 {
            run(|| panic!("it is to fail"));
        }
        let (give, take) = channel();
        for number in 0..100 {
            let give = give.clone();
            run(move || give.send(number).unwrap());
        }
        drop(give);
        assert_eq!(take.iter().sum::<i32>(), 4950);
    }
}
