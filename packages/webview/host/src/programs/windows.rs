//! Programs on Windows. A command is in a job, so that what it has begun itself is stopped with it. A shell is in a pseudo console (`ConPTY`,
//! which came with Windows 10 1809), and what runs in that ends when it closes, as with the window of a console.
mod console;
mod words;
use std::io;
use std::io::Error;
use std::mem::zeroed;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::os::windows::process::CommandExt;
use std::process::{Command, Stdio};
use std::ptr::null;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use console::{Console, fine, in_console, shape};
use windows_sys::Win32::Foundation::WAIT_OBJECT_0;
use windows_sys::Win32::System::Console::ResizePseudoConsole;
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JobObjectExtendedLimitInformation, SetInformationJobObject, TerminateJobObject,
};
use windows_sys::Win32::System::Threading::{
    CREATE_NO_WINDOW, GetExitCodeProcess, INFINITE, TerminateProcess, WaitForSingleObject,
};
use words::found;

use super::start::{Ready, Started};
use super::{GRACE, Size};

/// What a program ends with when it was stopped here, as when its console closes (`STATUS_CONTROL_C_EXIT`).
const STOPPED: u32 = 0xC000_013A;

fn locked<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}
/// Most functions of Windows give 0 when they fail.
fn done(answer: i32) -> io::Result<()> {
    if answer == 0 {
        Err(Error::last_os_error())
    } else {
        Ok(())
    }
}

/// As Windows takes it. None of them is large.
fn length<T>() -> u32 {
    size_of::<T>().try_into().unwrap_or(u32::MAX)
}

/// Ends all that is in it, also when this app ends without a word.
struct Job(OwnedHandle);
impl Job {
    fn new() -> io::Result<Self> {
        // SAFETY: both may be left out: a job without a name, for nobody else.
        let job = unsafe { CreateJobObjectW(null(), null()) };
        if job.is_null() {
            return Err(Error::last_os_error());
        }
        // SAFETY: it was made just now, and nobody else has it.
        let job = Self(unsafe { OwnedHandle::from_raw_handle(job) });
        job.limit(JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE)?;
        Ok(job)
    }
    fn limit(&self, limits: JOB_OBJECT_LIMIT) -> io::Result<()> {
        // SAFETY: zeros are "no limits". It is read with the size that it has.
        done(unsafe {
            let mut all: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
            all.BasicLimitInformation.LimitFlags = limits;
            SetInformationJobObject(
                self.0.as_raw_handle(),
                JobObjectExtendedLimitInformation,
                (&raw const all).cast(),
                length::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>(),
            )
        })
    }
}

#[derive(Default)]
struct State {
    is_gone: bool,
    is_stopping: bool,
}
pub struct Running {
    process: OwnedHandle,
    job: Mutex<Option<Job>>,
    console: Mutex<Option<Console>>,
    state: Mutex<State>,
}
impl Running {
    pub fn stop(self: &Arc<Self>) {
        let mut state = locked(&self.state);
        if state.is_gone || state.is_stopping {
            return;
        }
        state.is_stopping = true;
        drop(state);
        if let Some(job) = &*locked(&self.job) {
            // SAFETY: it is open.
            unsafe { TerminateJobObject(job.0.as_raw_handle(), STOPPED) };
            return;
        }
        let own = self.clone();
        // Closing may wait for what is in it
        std::thread::spawn(move || own.let_go());
        let own = self.clone();
        std::thread::spawn(move || {
            std::thread::sleep(GRACE);
            if !locked(&own.state).is_gone {
                // SAFETY: it is open for as long as this is there.
                unsafe { TerminateProcess(own.process.as_raw_handle(), STOPPED) };
            }
        });
    }
    /// Until it has ended. Gives its code, or nothing when it was stopped.
    pub fn wait(&self) -> Option<i64> {
        let mut code = 0;
        // SAFETY: it is open for as long as this is there, and the code is written to what it is given.
        let is_known = unsafe {
            WaitForSingleObject(self.process.as_raw_handle(), INFINITE) == WAIT_OBJECT_0
                && GetExitCodeProcess(self.process.as_raw_handle(), &raw mut code) != 0
        };
        let mut state = locked(&self.state);
        state.is_gone = true;
        let is_stopping = state.is_stopping;
        drop(state);
        if let Some(job) = locked(&self.job).take()
            && !is_stopping
        {
            // What it has left behind by itself may go on
            let _ = job.limit(0);
        }
        // The output of the console ends only when it closes
        self.let_go();
        (is_known && !is_stopping).then_some(code.into())
    }
    pub fn let_go(&self) {
        let console = locked(&self.console).take();
        drop(console);
    }
    pub fn resize(&self, size: Size) -> io::Result<()> {
        let console = locked(&self.console);
        let Some(console) = &*console else {
            return Err(io::ErrorKind::InvalidInput.into());
        };
        // SAFETY: it is open, as it is still here.
        let answer = unsafe { ResizePseudoConsole(console.0, shape(size)) };
        fine(answer)
    }
}

pub fn start(ready: &Ready) -> io::Result<Started> {
    let program = found(&ready.program)?;
    if let Some(size) = ready.terminal {
        return in_console(&program, ready, size);
    }
    let mut command = Command::new(program);
    command
        .args(&ready.args)
        .current_dir(&ready.folder)
        .envs(ready.env.iter().map(|(name, value)| (name, value)))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW);
    if let Some(rest) = &ready.as_it_is {
        command.raw_arg(rest);
    }
    let job = Job::new()?;
    let mut child = command.spawn()?;
    // It has not come so far as to begin another one yet: Windows still has to load it
    // SAFETY: both are open.
    let assigned =
        done(unsafe { AssignProcessToJobObject(job.0.as_raw_handle(), child.as_raw_handle()) });
    if let Err(error) = assigned {
        // One that has ended already needs none
        if child.try_wait()?.is_none() {
            let _ = child.kill();
            return Err(error);
        }
    }
    let (Some(input), Some(output), Some(errors)) =
        (child.stdin.take(), child.stdout.take(), child.stderr.take())
    else {
        return Err(Error::other("the program has no input or output"));
    };
    Ok(Started {
        input: Box::new(input),
        output: Box::new(output),
        errors: Some(Box::new(errors)),
        running: Running {
            process: child.into(),
            job: Mutex::new(Some(job)),
            console: Mutex::default(),
            state: Mutex::default(),
        },
    })
}

#[cfg(test)]
mod tests;
