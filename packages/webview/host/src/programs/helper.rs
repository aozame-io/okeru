//! The program of whoever makes the app, which its page may talk to. There is only this one, it lies beside the window under a name that is
//! made of the window's own, and it gets no arguments: the page can say what it wants of it, and not what runs.
//!
//! It begins when the page needs it first, and stays. Each question is a line of JSON on its standard input, and each answer a line on its
//! standard output, in any order. When the app ends, its input does too.
mod program;
use std::collections::HashMap;
use std::fmt::Write as _;
use std::io::{BufRead, BufReader, Error, Write};
use std::path::{Path, PathBuf};
use std::process::ChildStdin;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::{io, thread};

pub use program::{Speaks, begin, beside};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::app::about::About;
use crate::files::{FileNumber, Files};
use crate::names::HelpName;

/// What the page wants. The files are those that the person has given to it.
#[derive(Deserialize)]
pub struct Help {
    name: HelpName,
    #[serde(default)]
    value: Value,
    files: Vec<FileNumber>,
}
impl Help {
    /// The page never writes a path itself. The person has chosen these, or the maker of the app has said that the page may use them
    /// (`files`). What the page may only read is not kept from the helper: that is a program of the maker, and can do what the app can.
    pub fn with_paths(self, files: &Files) -> io::Result<Question> {
        let path = |number: &FileNumber| files.usual_path(*number);
        Ok(Question {
            id: 0,
            name: self.name.as_ref().to_owned(),
            files: self.files.iter().map(path).collect::<Result<_, _>>()?,
            value: self.value,
        })
    }
}
/// As the helper reads it.
#[derive(Serialize)]
pub struct Question {
    id: u64,
    name: String,
    value: Value,
    files: Vec<String>,
}
impl Question {
    /// Only in ASCII, with all else as `\u3042`. Some take more than `\n` for the end of a line, such as readline of Node U+2028, and the page
    /// could then write a question of its own, with files that nobody has chosen. Others read what comes in the letters of an old Windows.
    fn line(&self) -> io::Result<String> {
        let mut line = String::new();
        for letter in serde_json::to_string(self)?.chars() {
            if letter.is_ascii() {
                line.push(letter);
            } else {
                for unit in letter.encode_utf16(&mut [0; 2]) {
                    // A String takes all that is written to it
                    let _ = write!(line, "\\u{unit:04x}");
                }
            }
        }
        line.push('\n');
        Ok(line)
    }
}
/// As the helper writes it.
#[derive(Deserialize)]
struct Answer {
    id: u64,
    #[serde(flatten)]
    said: Said,
}
#[derive(Debug, Deserialize, PartialEq, Eq, Serialize)]
pub struct Said {
    #[serde(default)]
    value: Value,
    /// Why it could not, for the page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

type Then = Box<dyn FnOnce(io::Result<Said>) + Send>;
/// Those who wait for an answer. Nothing once the helper has ended.
type Waiting = Arc<Mutex<Option<HashMap<u64, Then>>>>;

fn locked<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

struct Running {
    last: u64,
    lines: Sender<String>,
    waiting: Waiting,
}
pub struct Helper {
    path: PathBuf,
    running: Mutex<Option<Running>>,
    /// Whether it is written down why it ends.
    is_logged: bool,
}
impl Helper {
    pub fn of(about: &About) -> io::Result<Option<Self>> {
        match about.helper {
            Some(Speaks::Lines) => Ok(Some(Self {
                is_logged: about.error_log,
                ..Self::at(beside()?)
            })),
            _ => Ok(None),
        }
    }
    fn at(path: PathBuf) -> Self {
        Self {
            path,
            running: Mutex::new(None),
            is_logged: false,
        }
    }
    /// `then` gets the answer, on another thread. One that has ended begins again.
    pub fn ask(&self, question: Question, then: impl FnOnce(io::Result<Said>) + Send + 'static) {
        if let Err((error, then)) = self.send(question, Box::new(then)) {
            then(Err(error));
        }
    }
    fn send(&self, mut question: Question, then: Then) -> Result<(), (Error, Then)> {
        let mut running = locked(&self.running);
        if running
            .as_ref()
            .is_none_or(|one| locked(&one.waiting).is_none())
        {
            *running = match Running::begin(&self.path, self.is_logged) {
                Ok(one) => Some(one),
                Err(error) => return Err((error, then)),
            };
        }
        let Some(one) = running.as_mut() else {
            return Err((ended(), then));
        };
        one.last += 1;
        question.id = one.last;
        let line = match question.line() {
            Ok(line) => line,
            Err(error) => return Err((error, then)),
        };
        match locked(&one.waiting).as_mut() {
            Some(waiting) => waiting.insert(question.id, then),
            None => return Err((ended(), then)),
        };
        // When nobody takes it any more, whoever saw that has told those who wait
        let _ = one.lines.send(line);
        Ok(())
    }
}
pub fn ended() -> Error {
    Error::other("the helper of the app has ended")
}
/// No answer will come any more.
pub(super) fn end(waiting: &Waiting) {
    let all = locked(waiting).take();
    for then in all.into_iter().flat_map(HashMap::into_values) {
        then(Err(ended()));
    }
}

impl Running {
    pub(super) fn begin(path: &Path, is_logged: bool) -> io::Result<Self> {
        let (program, input, output) = begin(path, is_logged)?;
        let waiting: Waiting = Arc::new(Mutex::new(Some(HashMap::new())));
        let (lines, taken) = channel();
        // On a thread of its own: one that does not read must not hold up those who ask
        let told = waiting.clone();
        thread::spawn(move || {
            if write_all(&taken, input).is_err() {
                end(&told);
            }
        });
        let told = waiting.clone();
        thread::spawn(move || {
            read_all(BufReader::new(output), &told);
            end(&told);
            program.wait();
        });
        Ok(Self {
            last: 0,
            lines,
            waiting,
        })
    }
}
/// Whoever makes the app still sees all of it. Gives where a helper in Rust panicked, and not why: that could have anything in it.
fn pass_on(from: impl BufRead) -> Option<String> {
    let mut place = None;
    for line in from.split(b'\n').map_while(Result::ok) {
        let line = String::from_utf8_lossy(&line);
        eprintln!("{line}");
        place = panicked_at(&line).or(place);
    }
    place
}
/// `thread 'main' panicked at src/main.rs:4:9:`
fn panicked_at(line: &str) -> Option<String> {
    let (before, place) = line
        .trim_end()
        .strip_suffix(':')?
        .split_once(" panicked at ")?;
    let mut parts = place.rsplitn(3, ':');
    let mut is_number = || parts.next().is_some_and(|part| part.parse::<u32>().is_ok());
    let is_place = before.starts_with("thread '") && is_number() && is_number();
    is_place.then(|| format!("panicked at {place}"))
}
/// Its input ends with this, and by that it knows that it is to end.
fn write_all(lines: &Receiver<String>, mut into: ChildStdin) -> io::Result<()> {
    for line in lines {
        into.write_all(line.as_bytes())?;
        into.flush()?;
    }
    Ok(())
}
fn read_all(from: impl BufRead, waiting: &Waiting) {
    for line in from.split(b'\n').map_while(Result::ok) {
        let answer = serde_json::from_slice::<Answer>(&line).ok();
        let found = answer.and_then(|Answer { id, said }| {
            let then = locked(waiting).as_mut()?.remove(&id)?;
            Some((then, said))
        });
        match found {
            Some((then, said)) => then(Ok(said)),
            // Such as what one writes to find a mistake
            None => eprintln!("okeru-webview: helper: {}", String::from_utf8_lossy(&line)),
        }
    }
}

#[cfg(test)]
mod tests;
