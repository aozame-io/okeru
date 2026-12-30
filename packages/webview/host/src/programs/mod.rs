//! Programs of the computer that a page runs, and terminals. Whoever can do this can do anything that the person can, so it is only for
//! an app whose maker has said so: any program (`--allow any-command`), or the few commands that `okeru.json` has in full.
//!
//! They belong to the page that began them. When the window closes, or the page is loaded again, they are stopped with all that they have
//! begun. On Windows and with terminals the system sees to that even when this app is killed.
pub mod helper;
pub mod link;

#[cfg(unix)]
mod family;
mod output;
#[cfg(unix)]
mod unix;
#[cfg(windows)]
mod windows;

use crate::app::allowed::{Allowed, What};
use crate::files::{FileNumber, Files};
use crate::host::answer::{answer, failed, json};
use crate::host::asked::said;
use crate::names::{Argument, PageWord, ShellText, ToRun, VariableName};
use output::Said;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::ffi::OsString;
use std::io::{self, Error, ErrorKind, Read, Write};
use std::num::NonZeroU16;
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;
#[cfg(unix)]
use unix as system;
#[cfg(windows)]
use windows as system;
use wry::RequestAsyncResponder;
use wry::http::StatusCode;

/// A program that was asked to end has so long for it.
const GRACE: Duration = Duration::from_secs(2);

/// In letters. Windows takes no more than this, and no terminal is as large.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(try_from = "NonZeroU16")]
struct Length(i16);
impl TryFrom<NonZeroU16> for Length {
    type Error = String;
    fn try_from(length: NonZeroU16) -> Result<Self, String> {
        let length = i16::try_from(length.get()).map(Self);
        length.map_err(|_| "a terminal is not as large as that".into())
    }
}
#[cfg(unix)]
impl From<Length> for u16 {
    fn from(length: Length) -> Self {
        length.0.cast_unsigned()
    }
}
#[cfg(windows)]
impl From<Length> for i16 {
    fn from(length: Length) -> Self {
        length.0
    }
}
#[derive(Clone, Copy, Debug, Deserialize)]
pub struct Size {
    columns: Length,
    rows: Length,
}

/// A text, or a file or folder that the person has given to the page. The page does not know where that is.
#[derive(Deserialize)]
#[serde(untagged)]
enum Part {
    File { file: FileNumber },
    Text(Argument),
}
impl Part {
    fn text(&self, files: &Files) -> io::Result<String> {
        match self {
            Self::Text(text) => Ok(text.as_ref().to_owned()),
            Self::File { file } => files.usual_path(*file),
        }
    }
}

/// What the page wants to begin.
#[derive(Deserialize)]
pub struct Start {
    page: PageWord,
    /// Without it, `shell`, or the shell of the person in a terminal.
    program: Option<ToRun>,
    /// A line for the shell of the system.
    shell: Option<ShellText>,
    args: Vec<Part>,
    folder: Option<Part>,
    env: HashMap<VariableName, Argument>,
    /// Without it, it is no terminal.
    terminal: Option<Size>,
}
/// What will run. All has been looked at.
struct Ready {
    program: OsString,
    args: Vec<String>,
    /// Goes to the program as it is, for `cmd.exe` reads its line in its own way.
    #[cfg(windows)]
    as_it_is: Option<String>,
    folder: PathBuf,
    env: Vec<(String, String)>,
    terminal: Option<Size>,
}
struct Started {
    input: Box<dyn Write + Send>,
    output: Box<dyn Read + Send>,
    /// A terminal has them in its output.
    errors: Option<Box<dyn Read + Send>>,
    running: system::Running,
}

/// Stands for one argument that the page chooses. An option it cannot be: that could make another command of it.
const ANY: &str = "*";
/// Stands for one file or folder that the person has chosen.
const FILE: &str = "<file>";
/// Programs of Windows have options such as `/s` too.
fn is_option(arg: &str) -> bool {
    arg.starts_with('-') || (cfg!(windows) && arg.starts_with('/'))
}
/// Whether the maker of the app has written this command.
fn is_written(commands: &[Vec<Argument>], program: &str, args: &[Part]) -> bool {
    commands.iter().any(|command| {
        let mut parts = command.iter().map(AsRef::as_ref);
        let is_program = parts.next() == Some(program);
        is_program
            && command.len() == args.len() + 1
            && parts.zip(args).all(|(part, arg)| match arg {
                // Its path is whole, so it begins with no `-`
                Part::File { .. } => part == ANY || part == FILE,
                Part::Text(arg) => {
                    let arg: &str = arg.as_ref();
                    part != FILE && (part == arg || (part == ANY && !is_option(arg)))
                }
            })
    })
}
fn refused(why: &str) -> Error {
    Error::new(ErrorKind::PermissionDenied, why)
}

impl Start {
    fn ready(self, may: &May) -> io::Result<Ready> {
        let May {
            allowed,
            commands,
            files,
            disk: _,
        } = may;
        if !allowed.has(What::AnyCommand) {
            let program = self.program.as_ref().map(AsRef::as_ref);
            let is_fine = program.is_some_and(|one| is_written(commands, one, &self.args));
            if self.shell.is_some() || !is_fine {
                return Err(refused("the app does not say that it runs this command"));
            }
            // Each could make another command of it: PATH, the settings that git and many others read in a folder, which the page may have
            // written itself, and the `!` by which `less` begins a shell
            if !self.env.is_empty() || self.folder.is_some() || self.terminal.is_some() {
                return Err(refused(
                    "variables, a folder and a terminal are only for an app with --allow any-command",
                ));
            }
        }
        let args = self.args.iter().map(|part| part.text(files));
        let args = args.collect::<io::Result<Vec<_>>>()?;
        let folder = match &self.folder {
            Some(part) => PathBuf::from(part.text(files)?),
            None => std::env::home_dir().unwrap_or_else(std::env::temp_dir),
        };
        if !folder.is_dir() {
            let text = format!("there is no folder {}", folder.display());
            return Err(Error::new(ErrorKind::NotFound, text));
        }
        let mut env = around(self.terminal.is_some());
        let own = self.env.iter();
        env.extend(own.map(|(name, value)| (name.as_ref().into(), value.as_ref().into())));
        let mut ready = Ready {
            program: OsString::new(),
            args,
            #[cfg(windows)]
            as_it_is: None,
            folder,
            env,
            terminal: self.terminal,
        };
        match (self.program, self.shell) {
            (Some(program), None) => {
                let path = Path::new(program.as_ref());
                if !path.is_absolute() && path.components().count() != 1 {
                    let text = format!("{} is neither a name nor a whole path", path.display());
                    return Err(Error::new(ErrorKind::InvalidInput, text));
                }
                ready.program = path.into();
            }
            (None, Some(line)) => ready.in_shell(line.as_ref()),
            (None, None) if ready.terminal.is_some() => ready.shell(),
            _ => {
                return Err(Error::new(
                    ErrorKind::InvalidInput,
                    "there is nothing to run",
                ));
            }
        }
        Ok(ready)
    }
}

#[cfg(unix)]
impl Ready {
    /// It is there on each of them, and reads the same everywhere. That of the person may be any.
    fn in_shell(&mut self, line: &str) {
        self.program = "/bin/sh".into();
        self.args = vec!["-c".into(), line.into()];
    }
    /// That of the person.
    fn shell(&mut self) {
        let usual = if cfg!(target_os = "macos") {
            "/bin/zsh"
        } else {
            "/bin/sh"
        };
        self.program = std::env::var_os("SHELL")
            .filter(|shell| !shell.is_empty())
            .unwrap_or_else(|| usual.into());
        // As the terminal of a Mac does. Its files say where the programs are, and nobody has read them for an app
        if cfg!(target_os = "macos") {
            self.args = vec!["-l".into()];
        }
    }
}
#[cfg(windows)]
impl Ready {
    /// 65001 is UTF-8, else it would write in the letters of an old Windows, such as `Shift_JIS`. A `cmd.exe` keeps those that it began with, so
    /// that a second one reads the line. The first one does not look into it, for `!` is filled in only after that (`/v:on`).
    fn in_shell(&mut self, line: &str) {
        self.shell();
        self.env.push(("OKERU_LINE".into(), line.into()));
        let line = r#"/d /v:on /s /c "chcp 65001>nul&"%COMSPEC%" /d /v:off /s /c "!OKERU_LINE!"""#;
        self.as_it_is = Some(line.into());
    }
    fn shell(&mut self) {
        self.program = std::env::var_os("COMSPEC").unwrap_or_else(|| "cmd.exe".into());
    }
}

/// What a program finds around it, besides what this app has.
fn around(is_terminal: bool) -> Vec<(String, String)> {
    let mut env = vec![];
    if is_terminal {
        env.push(("TERM".into(), "xterm-256color".into()));
        env.push(("COLORTERM".into(), "truecolor".into()));
    }
    #[cfg(target_os = "macos")]
    mac::add(&mut env);
    env
}
/// An app that is opened from the Dock knows neither the programs that the person has installed nor their language.
#[cfg(target_os = "macos")]
mod mac {
    use std::process::{Command, Stdio};
    use std::sync::OnceLock;
    use std::sync::mpsc::channel;
    use std::time::Duration;

    const MARK: &str = "okeru-path";
    /// The files of a shell may wait for something that never comes.
    const LONGEST: Duration = Duration::from_secs(5);

    /// What the shell of the person says after its files were read, as in a terminal. They may write something themselves.
    fn path() -> Option<String> {
        let shell = std::env::var_os("SHELL").unwrap_or_else(|| "/bin/zsh".into());
        let mut child = Command::new(shell)
            .args([
                "-ilc",
                &format!("/bin/echo {MARK}; /usr/bin/printenv PATH; /bin/echo {MARK}"),
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .ok()?;
        let output = child.stdout.take()?;
        let (give, take) = channel();
        std::thread::spawn(move || give.send(std::io::read_to_string(output)));
        let said = take.recv_timeout(LONGEST);
        let _ = child.kill();
        let _ = child.wait();
        let said = said.ok()?.ok()?;
        let path = said.split(MARK).nth(1)?.trim();
        path.contains('/').then(|| path.to_owned())
    }
    fn language() -> String {
        let own = sys_locale::get_locale().unwrap_or_default();
        let mut parts = own.split(['-', '_']);
        let (language, land) = (parts.next(), parts.next_back());
        let own = format!(
            "{}_{}.UTF-8",
            language.unwrap_or_default(),
            land.unwrap_or_default()
        );
        // Such as English in Japan, which it does not have
        if std::path::Path::new("/usr/share/locale")
            .join(&own)
            .is_dir()
        {
            own
        } else {
            "en_US.UTF-8".into()
        }
    }
    pub fn add(env: &mut Vec<(String, String)>) {
        static PATH: OnceLock<Option<String>> = OnceLock::new();
        if let Some(path) = PATH.get_or_init(path) {
            env.push(("PATH".into(), path.clone()));
        }
        if ["LC_ALL", "LC_CTYPE", "LANG"]
            .iter()
            .all(|name| std::env::var_os(name).is_none())
        {
            env.push(("LANG".into(), language()));
        }
    }
}

/// Nothing once there will be no more.
type Input = Arc<Mutex<Option<Sender<Typed>>>>;
type Told = Box<dyn FnOnce(io::Result<()>) + Send>;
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
                if !said.push(&part[..length]) && is_terminal {
                    break;
                }
            }
            Err(error) => match error.kind() {
                ErrorKind::Interrupted => {}
                ErrorKind::TimedOut if !said.has_ended() => {}
                // Linux ends a terminal with an error
                _ => break,
            },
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
struct Program {
    output: Arc<Said>,
    /// A terminal has none.
    errors: Option<Arc<Said>>,
    end: Arc<Said>,
    input: Input,
    running: Arc<system::Running>,
}
impl Program {
    fn begin(ready: &Ready) -> io::Result<Self> {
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
                code.map_or("null".into(), |code| code.to_string())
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
    fn said(&self, which: Which) -> Option<&Said> {
        match which {
            Which::Output => Some(&self.output),
            Which::Errors => self.errors.as_deref(),
            Which::End => Some(&self.end),
        }
    }
    /// The page is gone.
    fn drop_all(&self) {
        self.running.stop();
        locked(&self.input).take();
        for which in [Which::Output, Which::Errors, Which::End] {
            if let Some(said) = self.said(which) {
                said.forget();
            }
        }
    }
    fn is_over(&self) -> bool {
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
fn locked<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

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
    pub disk: Option<&'a crate::files::disk::Shared>,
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
    pub fn answer(&self, question: Question, may: &May, responder: RequestAsyncResponder) {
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
    fn begin(&self, start: Start, may: &May) -> io::Result<u32> {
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
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn start(mut what: Value) -> Start {
        let usual = json!({ "page": "a", "args": [], "env": {} });
        for (name, value) in usual.as_object().unwrap() {
            what.as_object_mut()
                .unwrap()
                .entry(name)
                .or_insert(value.clone());
        }
        serde_json::from_value(what).unwrap()
    }
    fn commands() -> Vec<Vec<Argument>> {
        serde_json::from_value(json!([
            ["git", "log", "-n", "*"],
            ["git", "status"],
            ["file", "<file>"]
        ]))
        .unwrap()
    }
    fn anything<T>(task: impl FnOnce(&May) -> T) -> T {
        task(&May {
            allowed: &Allowed::new(vec![What::AnyCommand]),
            commands: &[],
            files: &Files::default(),
            disk: None,
        })
    }
    fn is_refused(what: Value) -> bool {
        let files = Files::default();
        files.give(&std::env::temp_dir());
        let may = May {
            allowed: &Allowed::new(vec![]),
            commands: &commands(),
            files: &files,
            disk: None,
        };
        let ready = start(what).ready(&may);
        ready.is_err_and(|error| error.kind() == ErrorKind::PermissionDenied)
    }

    #[test]
    fn only_the_commands_that_are_written_run() {
        for fine in [
            json!({ "program": "git", "args": ["status"] }),
            json!({ "program": "git", "args": ["log", "-n", "3"] }),
            json!({ "program": "git", "args": ["log", "-n", { "file": 0 }] }),
            json!({ "program": "file", "args": [{ "file": 0 }] }),
        ] {
            assert!(!is_refused(fine.clone()), "{fine}");
        }
        for wrong in [
            json!({ "program": "git" }),
            json!({ "program": "sh", "args": ["status"] }),
            json!({ "program": "/tmp/git", "args": ["status"] }),
            json!({ "program": "git", "args": ["status", "-s"] }),
            json!({ "program": "git", "args": ["log", "-n", "--output=/tmp/a"] }),
            json!({ "program": "git", "args": ["status"], "env": { "PATH": "/tmp" } }),
            json!({ "program": "git", "args": ["status"], "folder": "/tmp" }),
            json!({ "program": "git", "args": ["status"], "folder": { "file": 0 } }),
            json!({ "program": "git", "args": ["status"], "terminal": { "columns": 80, "rows": 24 } }),
            json!({ "program": "file", "args": ["/etc/passwd"] }),
            json!({ "program": "file", "args": ["<file>"] }),
            json!({ "program": "git", "args": ["status"], "shell": "git status" }),
            json!({ "shell": "git status" }),
            json!({ "terminal": { "columns": 80, "rows": 24 } }),
        ] {
            assert!(is_refused(wrong.clone()), "{wrong}");
        }
    }

    #[test]
    fn what_the_page_chooses_is_no_option() {
        let given = |arg: &str| json!({ "program": "git", "args": ["log", "-n", arg] });
        assert!(is_refused(given("-3")));
        assert_eq!(is_refused(given("/s")), cfg!(windows));
    }

    #[test]
    fn a_file_that_was_not_given_is_no_argument() {
        let what = start(json!({ "program": "git", "args": [{ "file": 0 }] }));
        let error = anything(|may| what.ready(may)).err().unwrap();
        assert_eq!(error.kind(), ErrorKind::PermissionDenied);
    }

    #[test]
    fn a_program_is_a_name_or_a_whole_path() {
        for wrong in ["./a", "a/b", "../a"] {
            let ready = anything(|may| start(json!({ "program": wrong })).ready(may));
            assert_eq!(ready.err().unwrap().kind(), ErrorKind::InvalidInput);
        }
    }

    struct Window(Programs);
    impl Window {
        fn begin(&self, what: Value) -> io::Result<ProgramNumber> {
            let number = anything(|may| self.0.begin(start(what), may))?;
            Ok(ProgramNumber(number))
        }
        /// Nothing where it says nothing for so long.
        fn part(&self, number: ProgramNumber, which: Which) -> Option<io::Result<Vec<u8>>> {
            let (give, take) = channel();
            self.0.take(number, which, move |part| {
                let _ = give.send(part);
            });
            take.recv_timeout(Duration::from_secs(20)).ok()
        }
        fn next(&self, number: ProgramNumber, which: Which) -> io::Result<Vec<u8>> {
            self.part(number, which).expect("it says nothing")
        }
        fn all(&self, number: ProgramNumber, which: Which) -> String {
            let mut all = vec![];
            loop {
                let part = self.next(number, which).unwrap();
                if part.is_empty() {
                    return String::from_utf8(all).unwrap();
                }
                all.extend(part);
            }
        }
        /// Until it has said this.
        fn hears(&self, number: ProgramNumber, wanted: &str) -> String {
            // A letter may come in two parts, so they are put together before they are read
            let mut all = vec![];
            loop {
                let said = String::from_utf8_lossy(&all).into_owned();
                if said.contains(wanted) {
                    return said;
                }
                let Some(part) = self.part(number, Which::Output) else {
                    panic!("it does not say {wanted:?}, but {said:?}");
                };
                let part = part.unwrap();
                assert!(!part.is_empty(), "it ended after {said:?}");
                all.extend(part);
            }
        }
        fn types(&self, number: ProgramNumber, text: &str) {
            let (give, take) = channel();
            let told = Box::new(move |said| give.send(said).unwrap());
            self.0.write(number, text.into(), told);
            take.recv().unwrap().unwrap();
        }
    }
    impl Drop for Window {
        fn drop(&mut self) {
            self.0.close();
        }
    }
    fn window() -> Window {
        Window(Programs::default())
    }

    #[test]
    fn output_errors_and_the_code_come_apart() {
        let window = window();
        let line = "echo 牛乳&& echo wrong>&2&& exit 3";
        let number = window.begin(json!({ "shell": line })).unwrap();
        assert_eq!(window.all(number, Which::Output).trim(), "牛乳");
        assert_eq!(window.all(number, Which::Errors).trim(), "wrong");
        assert_eq!(window.all(number, Which::End), "3");
    }

    #[test]
    fn a_program_that_is_not_there_is_an_error_with_its_name() {
        let error = window().begin(json!({ "program": "okeru-none" })).err();
        let error = error.unwrap();
        assert_eq!(error.kind(), ErrorKind::NotFound);
        assert!(error.to_string().contains("okeru-none"), "{error}");
    }

    #[test]
    fn another_page_stops_what_the_one_before_began() {
        let window = window();
        let shell = if cfg!(windows) { "cmd" } else { "sh" };
        let number = window.begin(json!({ "program": shell })).unwrap();
        assert!(window.begin(json!({ "program": shell })).is_ok());
        window.0.turn_to(&"b".to_owned().try_into().unwrap());
        let gone = window.next(number, Which::Output).unwrap_err();
        assert_eq!(gone.kind(), ErrorKind::NotFound);
        assert!(window.begin(json!({ "program": shell })).is_err());
        assert!(
            window
                .begin(json!({ "page": "b", "program": shell }))
                .is_ok()
        );
    }

    #[cfg(unix)]
    #[test]
    fn input_goes_in_until_it_is_finished() {
        let window = window();
        let number = window.begin(json!({ "program": "cat" })).unwrap();
        window.types(number, "あ");
        assert_eq!(window.next(number, Which::Output).unwrap(), "あ".as_bytes());
        window.types(number, "い");
        window.0.finish(number).unwrap();
        assert_eq!(window.all(number, Which::Output), "い");
        assert_eq!(window.all(number, Which::End), "0");
    }

    #[cfg(unix)]
    fn runs(number: &str) -> bool {
        // One that has ended may stay in the list until its parent looks, and in a container nobody does
        let said = std::process::Command::new("ps")
            .args(["-o", "stat=", "-p", number.trim()])
            .output()
            .unwrap();
        let state = String::from_utf8(said.stdout).unwrap();
        !state.trim().is_empty() && !state.contains('Z')
    }

    #[cfg(unix)]
    #[test]
    fn what_a_program_has_begun_is_stopped_with_it() {
        let window = window();
        // One passes over what it is told
        let line =
            "(trap '' TERM; echo $(exec sh -c 'echo $PPID'); while :; do sleep 0.1; done) & wait";
        let number = window.begin(json!({ "shell": line })).unwrap();
        let inner = window.hears(number, "\n");
        assert!(runs(&inner));
        window.0.stop(number).unwrap();
        assert_eq!(window.all(number, Which::End), "null");
        thread::sleep(Duration::from_millis(200));
        assert!(!runs(&inner));
    }

    /// Each says its number, and none ends by what it is told first.
    #[cfg(unix)]
    #[test]
    fn nothing_hides_from_the_end() {
        let window = window();
        let stays = "sh -c 'trap \"\" HUP TERM; echo at $$.; while :; do sleep 0.1; done'";
        let terminal = json!({ "columns": 200, "rows": 24 });
        for (shell, line) in [
            ("sh", format!("{stays} &")),
            ("bash", format!("{stays} &")),
            ("sh", stays.to_owned()),
            ("bash", stays.to_owned()),
            ("bash", format!("nohup {stays} | cat")),
        ] {
            let what = json!({ "program": shell, "terminal": terminal });
            let number = window.begin(what).unwrap();
            window.types(number, &format!("{line}\r"));
            ends_all(&window, number, 1);
        }
        // In groups of their own, and one whose parent has ended
        let line = format!("set -m; {stays} & ({stays} & ); wait");
        let number = window.begin(json!({ "shell": line })).unwrap();
        ends_all(&window, number, 2);
    }
    #[cfg(unix)]
    fn ends_all(window: &Window, number: ProgramNumber, count: usize) {
        let mut said = String::new();
        let found = loop {
            said += &String::from_utf8_lossy(&window.next(number, Which::Output).unwrap());
            let parts = said.split("at ").skip(1);
            let found =
                parts.filter_map(|part| part.split_once('.').map(|(one, _)| one.to_owned()));
            let found: Vec<_> = found.filter(|one| one.parse::<i32>().is_ok()).collect();
            if found.len() == count {
                break found;
            }
        };
        assert!(found.iter().all(|one| runs(one)), "{found:?}");
        window.0.stop(number).unwrap();
        // It is said to have ended only when all have
        assert_eq!(window.all(number, Which::End), "null");
        assert!(!found.iter().any(|one| runs(one)), "{found:?} {said}");
    }

    #[cfg(unix)]
    #[test]
    fn a_server_that_was_left_behind_does_not_hold_the_page_up() {
        let window = window();
        let line = "sleep 5 & echo $!";
        let number = window.begin(json!({ "shell": line })).unwrap();
        let left = window.all(number, Which::Output);
        assert!(runs(&left));
        // SAFETY: it is the one of this test.
        unsafe { libc::kill(left.trim().parse().unwrap(), libc::SIGKILL) };
    }

    #[test]
    fn a_terminal_has_a_shell_and_a_size() {
        let window = window();
        let mut what = json!({ "terminal": { "columns": 91, "rows": 33 } });
        if cfg!(unix) {
            what["program"] = json!("/bin/sh");
        }
        let number = window.begin(what).unwrap();
        let ask = if cfg!(windows) {
            "mode con\r"
        } else {
            "stty size\r"
        };
        window.types(number, ask);
        window.hears(number, if cfg!(windows) { "91" } else { "33 91" });
        let size = json!({ "columns": 72, "rows": 20 });
        window
            .0
            .resize(number, serde_json::from_value(size).unwrap())
            .unwrap();
        window.types(number, ask);
        window.hears(number, if cfg!(windows) { "72" } else { "20 72" });
        window.types(number, "echo 牛乳\r");
        window.hears(number, "牛乳");
        window.types(number, "exit 4\r");
        window.all(number, Which::Output);
        assert_eq!(window.all(number, Which::End), "4");
        assert!(window.next(number, Which::Errors).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn a_key_stops_what_runs_in_a_terminal() {
        // As in an app that a script has begun with `&`
        // SAFETY: it takes two numbers. No other test here is told to end by it.
        unsafe { libc::signal(libc::SIGINT, libc::SIG_IGN) };
        let window = window();
        let terminal = json!({ "columns": 80, "rows": 24 });
        let number = window.begin(json!({ "program": "/bin/sh", "terminal": terminal }));
        let number = number.unwrap();
        // It says so itself, for a key that comes while the shell is still beginning it can get lost there
        window.types(number, "sh -c 'echo a$((1+1)); exec sleep 60'\r");
        window.hears(number, "a2");
        window.types(number, "\u{3}");
        window.types(number, "echo b$((1+1))\r");
        window.hears(number, "b2");
    }

    #[cfg(unix)]
    #[test]
    fn closing_a_terminal_ends_what_runs_in_it() {
        let window = window();
        let terminal = json!({ "columns": 80, "rows": 24 });
        let number = window.begin(json!({ "program": "/bin/sh", "terminal": terminal }));
        let number = number.unwrap();
        window.types(number, "sh -c 'echo at $$; sleep 60; :'\r");
        let mut said = window.hears(number, "at ");
        // The terminal shows what was typed, too. All of it may have come at once, and nothing more comes then
        let line = |text: &str| {
            let (first, _) = text.split_once(['\r', '\n'])?;
            first.parse::<i32>().ok().map(|_| first.to_owned())
        };
        let digits = loop {
            if let Some(found) = said.split("at ").find_map(line) {
                break found;
            }
            said += &window.hears(number, "\n");
        };
        assert!(runs(&digits));
        window.0.stop(number).unwrap();
        assert_eq!(window.all(number, Which::End), "null");
        thread::sleep(Duration::from_millis(500));
        assert!(!runs(&digits));
    }
}
