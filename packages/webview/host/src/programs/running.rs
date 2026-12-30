//! A program that runs: what goes in, what comes out, and how it ends.
use std::io::{Error, ErrorKind, Read, Write};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::Duration;
use std::{io, thread};

use super::GRACE;
use super::output::Said;
use super::start::{Ready, Started};
#[cfg(unix)]
use super::unix as system;
#[cfg(windows)]
use super::windows as system;

/// Nothing once there will be no more.
type Input = Arc<Mutex<Option<Sender<Typed>>>>;
pub(super) type Told = Box<dyn FnOnce(io::Result<()>) + Send>;
/// What the page has written, and who wants to know when the program has it.
type Typed = (Vec<u8>, Told);
fn write_all(all: &Receiver<Typed>, mut into: Box<dyn Write + Send>) {
    for (bytes, then) in all {
        then(into.write_all(&bytes).and_then(|()| into.flush()));
    }
}
fn read_all(mut from: Box<dyn Read + Send>, said: &Said, is_terminal: bool) {
    let mut part = vec![0; 64 * 1024];
    loop {
        match from.read(&mut part) {
            Ok(0) => break,
            Ok(length) => {
                // What was left behind may still write, and must not fail for it. In a terminal it is to see that it has closed
                if !said.push(part.get(..length).unwrap_or_default()) && is_terminal {
                    break;
                }
            }
            Err(error) if error.kind() == ErrorKind::Interrupted => {}
            Err(error) if error.kind() == ErrorKind::TimedOut && !said.has_ended() => {}
            // Linux ends a terminal with an error
            Err(_) => break,
        }
    }
    said.end();
}

/// Of what the page can read.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Which {
    Output,
    Errors,
    /// Its code, once.
    End,
}
#[derive(Clone)]
pub(super) struct Program {
    output: Arc<Said>,
    /// A terminal has none.
    errors: Option<Arc<Said>>,
    end: Arc<Said>,
    pub(super) input: Input,
    pub(super) running: Arc<system::Running>,
}
impl Program {
    pub(super) fn begin(ready: &Ready) -> io::Result<Self> {
        let is_terminal = ready.terminal.is_some();
        // Before it is there, so that an app that ends right now waits for it
        living(|count| *count += 1);
        let started = system::start(ready).map_err(|error| {
            living(|count| *count -= 1);
            // Without this it says only that there is no such file
            let text = format!("{} does not run: {error}", ready.program.display());
            Error::new(error.kind(), text)
        })?;
        let Started {
            input,
            output: from,
            errors: errors_from,
            running,
        } = started;
        let (give, typed) = channel();
        let [output, end] = std::array::from_fn(|_| Arc::new(Said::default()));
        let input_now: Input = Arc::new(Mutex::new(Some(give)));
        let running = Arc::new(running);
        thread::spawn(move || write_all(&typed, input));
        let into = output.clone();
        thread::spawn(move || read_all(from, &into, is_terminal));
        let errors = errors_from.map(|from| {
            let errors = Arc::new(Said::default());
            let into = errors.clone();
            thread::spawn(move || read_all(from, &into, false));
            errors
        });
        let all = Self {
            output,
            errors,
            end,
            input: input_now,
            running,
        };
        let own = all.clone();
        thread::spawn(move || {
            let Self {
                output,
                errors,
                end,
                input,
                running,
            } = own;
            let code = running.wait();
            living(|count| *count -= 1);
            end.push(
                code.map_or_else(|| "null".into(), |code| code.to_string())
                    .as_bytes(),
            );
            end.end();
            output.settle();
            if let Some(errors) = errors {
                errors.settle();
            }
            locked(&input).take();
            running.let_go();
        });
        Ok(all)
    }
    pub(super) fn said(&self, which: Which) -> Option<&Said> {
        match which {
            Which::Output => Some(&self.output),
            Which::Errors => self.errors.as_deref(),
            Which::End => Some(&self.end),
        }
    }
    /// The page is gone.
    pub(super) fn drop_all(&self) {
        self.running.stop();
        locked(&self.input).take();
        for which in [Which::Output, Which::Errors, Which::End] {
            if let Some(said) = self.said(which) {
                said.forget();
            }
        }
    }
    pub(super) fn is_over(&self) -> bool {
        // The page asks for the code only once
        self.end.is_empty()
            && self.output.is_told()
            && self.errors.as_ref().is_none_or(|errors| errors.is_told())
    }
}

/// How many run in all windows.
static LIVING: (Mutex<usize>, Condvar) = (Mutex::new(0), Condvar::new());
fn living(change: impl FnOnce(&mut usize)) {
    change(&mut locked(&LIVING.0));
    LIVING.1.notify_all();
}
/// The windows have closed, and their programs were told to end. The app waits for that, but not for ever.
pub fn wait() {
    let longest = GRACE + Duration::from_secs(1);
    let count = locked(&LIVING.0);
    let _ = LIVING
        .1
        .wait_timeout_while(count, longest, |count| *count > 0);
}
pub(super) fn locked<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}
