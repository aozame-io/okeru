//! What a page wants to begin, and whether it may.
use std::collections::HashMap;
use std::ffi::OsString;
use std::io;
use std::io::{Error, ErrorKind, Read, Write};
use std::num::NonZeroU16;
use std::path::{Path, PathBuf};

use serde::Deserialize;

use super::May;
#[cfg(target_os = "macos")]
use super::mac;
#[cfg(unix)]
use super::unix as system;
#[cfg(windows)]
use super::windows as system;
use crate::app::allowed::What;
use crate::files::{FileNumber, Files};
use crate::names::{Argument, PageWord, ShellText, ToRun, VariableName};

/// In letters. Windows takes no more than this, and no terminal is as large.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(try_from = "NonZeroU16")]
pub(super) struct Length(i16);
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
    pub(super) columns: Length,
    pub(super) rows: Length,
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
    pub(super) page: PageWord,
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
pub(super) struct Ready {
    pub(super) program: OsString,
    pub(super) args: Vec<String>,
    /// Goes to the program as it is, for `cmd.exe` reads its line in its own way.
    #[cfg(windows)]
    pub(super) as_it_is: Option<String>,
    pub(super) folder: PathBuf,
    pub(super) env: Vec<(String, String)>,
    pub(super) terminal: Option<Size>,
}
pub(super) struct Started {
    pub(super) input: Box<dyn Write + Send>,
    pub(super) output: Box<dyn Read + Send>,
    /// A terminal has them in its output.
    pub(super) errors: Option<Box<dyn Read + Send>>,
    pub(super) running: system::Running,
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
    pub(super) fn ready(self, may: &May<'_>) -> io::Result<Ready> {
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
