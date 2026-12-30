//! What the program does all the time: it takes what the window sends, and begins what the pages call.
use std::any::Any;
use std::collections::{HashMap, VecDeque};
use std::fs::File;
use std::io::{self, BufReader};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::{Condvar, Mutex, MutexGuard, OnceLock, PoisonError};
use std::{env, thread};

use crate::function::Everything;
use crate::page::Link;
use crate::{Result, standard, wire};

/// By this, whoever puts the app together knows that the program speaks in frames, and in which ones (`src/helper.ts`).
#[used]
static SPEAKS: [u8; 24] = *b"okeru-helper-speaks:v1;;";
/// Says what TypeScript is to know of the functions, and ends.
const TELL: &str = "OKERU_TELL_TYPES";

static INTO: OnceLock<Mutex<File>> = OnceLock::new();
/// How many threads are at work for a page.
static BUSY: (Mutex<usize>, Condvar) = (Mutex::new(0), Condvar::new());

/// Waits for what the page calls. It comes back when the app has ended, and all that was begun is done.
///
/// # Panics
/// When the program was not opened by an app.
#[expect(
    clippy::expect_used,
    clippy::print_stdout,
    reason = "the build reads what is printed, and only the maker sees it stop"
)]
pub fn run() {
    if env::var_os(TELL).is_some() {
        let told = serde_json::to_string(&Everything::new());
        println!("{}", told.expect("names and texts are always JSON"));
        return;
    }
    std::hint::black_box(&SPEAKS);
    let (from, into) = standard::take().expect("only an app opens its helper");
    // Nobody else has called this, for a program has one input
    assert!(
        INTO.set(Mutex::new(into)).is_ok(),
        "okeru::run() is called once"
    );
    if let Err(error) = listen(from) {
        eprintln!("okeru: {error}. An app opens this program by itself: it is its helper");
    }
    let _busy = BUSY
        .1
        .wait_while(lock(&BUSY.0), |count| *count > 0)
        .unwrap_or_else(PoisonError::into_inner);
}
fn listen(from: File) -> io::Result<()> {
    let mut from = BufReader::with_capacity(64 * 1024, from);
    let mut pages = HashMap::new();
    let read = loop {
        let frame = match wire::read(&mut from) {
            Ok(Some(frame)) => frame,
            Ok(None) => break Ok(()),
            Err(error) => break Err(error),
        };
        let number = frame.page;
        let is_gone = matches!(frame.head, wire::Head::Gone);
        let page = pages.entry(number).or_insert_with(|| Link::new(number));
        page.take(frame);
        if is_gone {
            pages.remove(&number);
        }
    };
    // The app has ended
    for page in pages.values() {
        page.gone();
    }
    read
}
pub fn send(write: impl FnOnce(&mut File) -> io::Result<()>) -> io::Result<()> {
    let into = INTO.get().ok_or(io::ErrorKind::NotConnected)?;
    write(&mut lock(into))
}
type Task = Box<dyn FnOnce() + Send>;
/// Threads that have nothing to do, and what they are to do next. To begin one takes longer than most calls.
struct Rest {
    tasks: VecDeque<Task>,
    free: usize,
}
static REST: (Mutex<Rest>, Condvar) = (
    Mutex::new(Rest {
        tasks: VecDeque::new(),
        free: 0,
    }),
    Condvar::new(),
);
/// How many wait for more to do. The others end.
const FREE: usize = 16;

/// Begins at once, however many others there are: each may wait for something. The program does not end before this has.
pub fn thread(task: impl FnOnce() + Send + 'static) {
    *lock(&BUSY.0) += 1;
    let mut rest = lock(&REST.0);
    rest.tasks.push_back(Box::new(task));
    if rest.free >= rest.tasks.len() {
        REST.1.notify_one();
        return;
    }
    drop(rest);
    thread::spawn(|| {
        while let Some(task) = next() {
            let _ = caught(|| {
                task();
                Ok(())
            });
            *lock(&BUSY.0) -= 1;
            BUSY.1.notify_all();
        }
    });
}
pub(super) fn next() -> Option<Task> {
    let mut rest = lock(&REST.0);
    if let Some(task) = rest.tasks.pop_front() {
        return Some(task);
    }
    if rest.free >= FREE {
        return None;
    }
    rest.free += 1;
    let mut rest = REST
        .1
        .wait_while(rest, |rest| rest.tasks.is_empty())
        .unwrap_or_else(PoisonError::into_inner);
    rest.free -= 1;
    rest.tasks.pop_front()
}
fn lock<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}
/// One function that panics does not end the others, and the page hears of it.
pub fn caught<T>(task: impl FnOnce() -> Result<T>) -> Result<T> {
    catch_unwind(AssertUnwindSafe(task)).unwrap_or_else(|why| Err(text(&*why).into()))
}
fn text(why: &(dyn Any + Send)) -> String {
    let text = why
        .downcast_ref::<&str>()
        .copied()
        .or_else(|| why.downcast_ref::<String>().map(String::as_str));
    format!(
        "the helper has panicked: {}",
        text.unwrap_or("nobody said why")
    )
}
