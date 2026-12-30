//! Programs of the computer that a page runs, and terminals. Whoever can do this can do anything that the person can, so it is only for
//! an app whose maker has said so: any program (`--allow any-command`), or the few commands that `okeru.json` has in full.
//!
//! They belong to the page that began them. When the window closes, or the page is loaded again, they are stopped with all that they have
//! begun. On Windows and with terminals the system sees to that even when this app is killed.
pub mod helper;
pub mod link;
#[cfg(target_os = "macos")]
#[path = "programs/macos.rs"]
mod mac;
mod running;
mod start;

#[cfg(unix)]
mod family;
mod output;
#[cfg(unix)]
mod unix;
#[cfg(windows)]
mod windows;

use std::collections::{HashMap, HashSet};
use std::io;
use std::io::{Error, ErrorKind};
use std::str::FromStr;
use std::sync::Mutex;
use std::time::Duration;

use running::{Program, Told};
pub use running::{Which, wait};
pub use start::{Size, Start};
use wry::RequestAsyncResponder;
use wry::http::StatusCode;

use crate::app::allowed::Allowed;
use crate::app::locked::locked;
use crate::files::Files;
use crate::files::disk::Shared;
use crate::host::answer::{answer, failed, json};
use crate::host::asked::said;
use crate::names::{Argument, PageWord};

/// A program that was asked to end has so long for it.
const GRACE: Duration = Duration::from_secs(2);

/// What the page may ask about programs.
pub enum Question {
    /// The page was loaded, and calls itself this.
    Page(PageWord),
    Run(Start),
    /// The next part of what a program writes, or its code.
    Take(ProgramNumber, Which),
    Type(ProgramNumber, Vec<u8>),
    /// There will be no more input.
    Finish(ProgramNumber),
    Resize(ProgramNumber, Size),
    Stop(ProgramNumber),
}

impl Question {
    pub fn read(name: &str, number: &str, body: &[u8]) -> Result<Self, String> {
        Ok(match name {
            "page" => Self::Page(said(body)?),
            "run" => Self::Run(said(body)?),
            "output" => Self::Take(number.parse()?, Which::Output),
            "errors" => Self::Take(number.parse()?, Which::Errors),
            "end" => Self::Take(number.parse()?, Which::End),
            "type" => Self::Type(number.parse()?, body.to_vec()),
            "finish" => Self::Finish(number.parse()?),
            "terminal" => Self::Resize(number.parse()?, said(body)?),
            "stop" => Self::Stop(number.parse()?),
            _ => return Err("there is no such question".into()),
        })
    }
}

/// What the page may do.
pub struct May<'a> {
    pub allowed: &'a Allowed,
    pub commands: &'a [Vec<Argument>],
    pub files: &'a Files,
    /// For an app that uses files by where they are.
    pub disk: Option<&'a Shared>,
}

/// What the page knows a program by.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub struct ProgramNumber(u32);

impl FromStr for ProgramNumber {
    type Err = String;

    fn from_str(text: &str) -> Result<Self, String> {
        let number = text.parse().map(Self);
        number.map_err(|_| "it has no number of a program".into())
    }
}

#[derive(Default)]
struct Inside {
    all: HashMap<ProgramNumber, Program>,
    last: u32,
    /// The page that is there now, by a word that it made up when it was loaded.
    page: Option<PageWord>,
    /// Those before it. What they asked last may come only now.
    before: HashSet<PageWord>,
    is_closed: bool,
}

impl Inside {
    /// Whether the page is still there.
    fn turn_to(&mut self, page: &PageWord) -> bool {
        if self.is_closed || self.before.contains(page) {
            return false;
        }
        if self.page.as_ref() != Some(page) {
            self.before.extend(self.page.replace(page.clone()));
            self.stop_all();
        }
        true
    }

    fn stop_all(&mut self) {
        for (_, program) in self.all.drain() {
            program.drop_all();
        }
    }
}

/// Of one window.
#[derive(Default)]
pub struct Programs(Mutex<Inside>);

impl Programs {
    pub fn answer(&self, question: Question, may: &May<'_>, responder: RequestAsyncResponder) {
        let respond = |said: io::Result<Vec<u8>>| match said {
            Ok(bytes) => answer(StatusCode::OK, "application/octet-stream", bytes),
            Err(error) => failed(&error),
        };
        let done = match question {
            Question::Page(page) => {
                self.turn_to(&page);
                Ok(())
            }
            Question::Run(start) => {
                let begun = self.begin(start, may);
                responder.respond(begun.map_or_else(|error| failed(&error), |one| json(&one)));
                return;
            }
            // It may take a long time, and no thread waits for it
            Question::Take(number, which) => {
                self.take(number, which, move |part| responder.respond(respond(part)));
                return;
            }
            Question::Type(number, typed) => {
                let then = move |said: io::Result<()>| {
                    responder.respond(respond(said.map(|()| vec![])));
                };
                self.write(number, typed, Box::new(then));
                return;
            }
            Question::Finish(number) => self.finish(number),
            Question::Resize(number, size) => self.resize(number, size),
            Question::Stop(number) => self.stop(number),
        };
        responder.respond(respond(done.map(|()| vec![])));
    }

    /// A page was loaded.
    fn turn_to(&self, page: &PageWord) {
        locked(&self.0).turn_to(page);
    }

    fn begin(&self, start: Start, may: &May<'_>) -> io::Result<u32> {
        let gone = || Error::other("the page has gone");
        let page = start.page.clone();
        // Nobody puts something else in the place of what the page has been given, while it is looked up
        let turn = may.disk.map(|disk| disk.together());
        let ready = start.ready(may)?;
        drop(turn);
        if !locked(&self.0).turn_to(&page) {
            return Err(gone());
        }
        // It may take a moment, and others go on in it
        let program = Program::begin(&ready)?;
        let mut inside = locked(&self.0);
        if inside.is_closed || inside.page.as_ref() != Some(&page) {
            program.drop_all();
            return Err(gone());
        }
        inside.all.retain(|_, one| !one.is_over());
        inside.last += 1;
        let number = inside.last;
        inside.all.insert(ProgramNumber(number), program);
        Ok(number)
    }

    fn get(&self, number: ProgramNumber) -> io::Result<Program> {
        let found = locked(&self.0).all.get(&number).cloned();
        found.ok_or_else(|| Error::new(ErrorKind::NotFound, "there is no such program"))
    }

    /// `then` gets the next part, or an empty one when there will be no more.
    fn take(
        &self,
        number: ProgramNumber,
        which: Which,
        then: impl FnOnce(io::Result<Vec<u8>>) + Send + 'static,
    ) {
        match self.get(number) {
            Err(error) => then(Err(error)),
            Ok(program) => match program.said(which) {
                None => then(Err(ErrorKind::NotFound.into())),
                Some(said) => said.take(Box::new(move |part| then(Ok(part)))),
            },
        }
    }

    /// `then` comes to know when the program has it.
    fn write(&self, number: ProgramNumber, bytes: Vec<u8>, then: Told) {
        let ended = || Error::other("the program does not read any more");
        let program = match self.get(number) {
            Ok(program) => program,
            Err(error) => return then(Err(error)),
        };
        let input = locked(&program.input).clone();
        match input {
            None => then(Err(ended())),
            Some(input) => {
                if let Err(back) = input.send((bytes, then)) {
                    let (_, then) = back.0;
                    then(Err(ended()));
                }
            }
        }
    }

    /// There will be no more input. What was written before still comes.
    fn finish(&self, number: ProgramNumber) -> io::Result<()> {
        locked(&self.get(number)?.input).take();
        Ok(())
    }

    fn resize(&self, number: ProgramNumber, size: Size) -> io::Result<()> {
        self.get(number)?.running.resize(size)
    }

    fn stop(&self, number: ProgramNumber) -> io::Result<()> {
        self.get(number)?.running.stop();
        Ok(())
    }

    /// The window has closed.
    pub fn close(&self) {
        let mut inside = locked(&self.0);
        inside.is_closed = true;
        inside.stop_all();
    }
}

#[cfg(test)]
mod tests;
