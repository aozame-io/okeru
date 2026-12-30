//! The program of the maker, beside the window.
use std::env::consts::EXE_SUFFIX;
use std::io::{BufReader, Error};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::thread::JoinHandle;
use std::{env, io, thread};

use serde::Deserialize;

use super::{ended, pass_on};
use crate::app::log;

/// How the window and the helper speak with each other. Whoever puts the app together sees it in the program (`src/helper.ts`).
#[derive(Clone, Copy, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Speaks {
    /// Lines of JSON, which any language can read.
    Lines,
    /// As the crate `okeru` has it (`link.rs`).
    Frames,
}

/// Where it lies.
pub fn beside() -> io::Result<PathBuf> {
    // `helperOf` in `src/about.ts` gives it the same name
    let own = env::current_exe()?.canonicalize()?;
    let mut name = own.file_stem().unwrap_or_default().to_owned();
    name.push("-helper");
    name.push(EXE_SUFFIX);
    Ok(own.with_file_name(name))
}

/// It runs until its output ends.
pub struct Program {
    child: Child,
    /// Where it panicked, when it is written down why it ends.
    errors: Option<JoinHandle<Option<String>>>,
}

impl Program {
    pub fn kill(&mut self) {
        // It may have ended already
        let _ = self.child.kill();
    }

    /// Once its output has ended.
    pub fn wait(mut self) {
        let status = self.child.wait();
        let Some((status, errors)) = status.ok().zip(self.errors) else {
            return;
        };
        let place = errors.join().ok().flatten().unwrap_or_default();
        if !status.success() {
            log::note(
                "The helper crashed or failed",
                &format!("{status}\n{place}"),
            );
        }
    }
}

pub fn begin(path: &Path, is_logged: bool) -> io::Result<(Program, ChildStdin, ChildStdout)> {
    let mut command = Command::new(path);
    // What it writes there is for whoever makes the app
    command.stdin(Stdio::piped()).stdout(Stdio::piped());
    if is_logged {
        command.stderr(Stdio::piped());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = command.spawn().map_err(|error| {
        log::note("The helper did not open", &error.to_string());
        Error::other(format!("the helper of the app does not open: {error}"))
    })?;
    let (Some(input), Some(output)) = (child.stdin.take(), child.stdout.take()) else {
        return Err(ended());
    };
    let errors = child.stderr.take();
    let errors = errors.map(|errors| thread::spawn(|| pass_on(BufReader::new(errors))));
    Ok((Program { child, errors }, input, output))
}
