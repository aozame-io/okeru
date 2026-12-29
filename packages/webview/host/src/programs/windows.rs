//! Programs on Windows. A command is in a job, so that what it has begun itself is stopped with it. A shell is in a pseudo console (`ConPTY`,
//! which came with Windows 10 1809), and what runs in that ends when it closes, as with the window of a console.
use super::{GRACE, Ready, Size, Started};
use std::collections::BTreeMap;
use std::ffi::{OsStr, OsString, c_void};
use std::io::{self, Error, pipe};
use std::mem::{size_of, zeroed};
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::ptr::{null, null_mut};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use windows_sys::Win32::Foundation::{HANDLE, INVALID_HANDLE_VALUE, WAIT_OBJECT_0};
use windows_sys::Win32::System::Console::{
    COORD, ClosePseudoConsole, CreatePseudoConsole, HPCON, ResizePseudoConsole,
};
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JobObjectExtendedLimitInformation, SetInformationJobObject, TerminateJobObject,
};
use windows_sys::Win32::System::Threading::{
    CREATE_NO_WINDOW, CREATE_UNICODE_ENVIRONMENT, CreateProcessW, DeleteProcThreadAttributeList,
    EXTENDED_STARTUPINFO_PRESENT, GetExitCodeProcess, INFINITE, InitializeProcThreadAttributeList,
    PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, PROCESS_INFORMATION, STARTF_USESTDHANDLES, STARTUPINFOEXW,
    TerminateProcess, UpdateProcThreadAttribute, WaitForSingleObject,
};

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

/// A pseudo console, which closes only once.
struct Console(HPCON);
impl Drop for Console {
    fn drop(&mut self) {
        // SAFETY: it is open, as only this closes it. On an old Windows it waits until all was read, and somebody reads until the end.
        unsafe { ClosePseudoConsole(self.0) };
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
/// What newer functions of Windows give: less than 0 when they fail.
fn fine(answer: i32) -> io::Result<()> {
    if answer < 0 {
        Err(Error::from_raw_os_error(answer))
    } else {
        Ok(())
    }
}
fn shape(size: Size) -> COORD {
    COORD {
        X: size.columns.into(),
        Y: size.rows.into(),
    }
}

/// Such as `npm`, which is a `npm.cmd`. Windows itself looks only for `.exe`. Nothing in the folder of the command is taken by its bare
/// name, unlike in a console: it may be a folder that somebody else has filled.
fn found(program: &OsStr) -> io::Result<PathBuf> {
    let missing = || {
        let text = format!("there is no program {}", program.display());
        Error::new(io::ErrorKind::NotFound, text)
    };
    let path = Path::new(program);
    let with_ending = |path: PathBuf| {
        let endings = ["", ".exe", ".cmd", ".bat", ".com"];
        endings.iter().find_map(|ending| {
            // Without an ending it is no program for Windows, but such as the script of npm for other systems
            if ending.is_empty() && path.extension().is_none() {
                return None;
            }
            let mut whole = path.clone().into_os_string();
            whole.push(ending);
            let whole = PathBuf::from(whole);
            whole.is_file().then_some(whole)
        })
    };
    if path.is_absolute() {
        return with_ending(path.to_owned()).ok_or_else(missing);
    }
    let all = std::env::var_os("PATH").unwrap_or_default();
    std::env::split_paths(&all)
        .filter(|folder| folder.is_absolute())
        .find_map(|folder| with_ending(folder.join(path)))
        .ok_or_else(missing)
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

fn wide(text: &OsStr) -> io::Result<Vec<u16>> {
    let mut all: Vec<u16> = text.encode_wide().collect();
    if all.contains(&0) {
        return Err(Error::new(
            io::ErrorKind::InvalidInput,
            "a text with a zero in it",
        ));
    }
    all.push(0);
    Ok(all)
}
/// As a program takes its line apart again (`CommandLineToArgvW`).
fn quoted(part: &str) -> String {
    if !part.is_empty() && !part.contains([' ', '\t', '\n', '\u{b}', '"']) {
        return part.to_owned();
    }
    let mut all = String::from('"');
    let mut slashes = 0;
    for letter in part.chars() {
        if letter == '\\' {
            slashes += 1;
        } else {
            if letter == '"' {
                // Those before it are doubled, and one more is for itself
                all.extend(std::iter::repeat_n('\\', slashes + 1));
            }
            slashes = 0;
        }
        all.push(letter);
    }
    all.extend(std::iter::repeat_n('\\', slashes));
    all.push('"');
    all
}
/// What the program finds around it, as Windows wants it: `A=1\0B=2\0\0`, in order, and with names that are the same in any case.
fn around(more: &[(String, String)]) -> io::Result<Vec<u16>> {
    let own = std::env::vars_os();
    let more = more.iter().map(|(name, value)| (name.into(), value.into()));
    let all: BTreeMap<OsString, (OsString, OsString)> = own
        .chain(more)
        .map(|(name, value)| (name.to_ascii_uppercase(), (name, value)))
        .collect();
    let mut block = vec![];
    for (name, value) in all.into_values() {
        let mut line = name;
        line.push("=");
        line.push(value);
        block.extend(wide(&line)?);
    }
    block.push(0);
    Ok(block)
}

/// Tells Windows in which console the program begins.
struct Attributes(Vec<usize>);
impl Attributes {
    fn of(console: &Console) -> io::Result<Self> {
        let mut size = 0;
        // SAFETY: without a list it only says how large one has to be, and fails.
        unsafe { InitializeProcThreadAttributeList(null_mut(), 1, 0, &raw mut size) };
        let mut list = vec![0_usize; size.div_ceil(size_of::<usize>())];
        // SAFETY: the list is as large as was asked for.
        done(unsafe {
            InitializeProcThreadAttributeList(list.as_mut_ptr().cast(), 1, 0, &raw mut size)
        })?;
        let mut all = Self(list);
        // SAFETY: the list is there now, and has room for one. A console stands for itself here, and not the place where it is.
        done(unsafe {
            UpdateProcThreadAttribute(
                all.0.as_mut_ptr().cast(),
                0,
                PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE as usize,
                console.0 as *const c_void,
                size_of::<HPCON>(),
                null_mut(),
                null(),
            )
        })?;
        Ok(all)
    }
}
impl Drop for Attributes {
    fn drop(&mut self) {
        // SAFETY: it was made in `of`.
        unsafe { DeleteProcThreadAttributeList(self.0.as_mut_ptr().cast()) };
    }
}

fn in_console(program: &Path, ready: &Ready, size: Size) -> io::Result<Started> {
    let ending = program.extension().unwrap_or_default();
    if ["cmd", "bat"]
        .iter()
        .any(|one| ending.eq_ignore_ascii_case(one))
    {
        // cmd.exe reads their line in its own way, where a letter in an argument may begin another command
        return Err(Error::new(
            io::ErrorKind::InvalidInput,
            "a .cmd or .bat file does not open in a terminal. Open the shell, and write its name there",
        ));
    }
    let name = program.to_string_lossy();
    let mut line: Vec<String> = vec![quoted(&name)];
    line.extend(ready.args.iter().map(|part| quoted(part)));
    let mut line = wide(OsStr::new(&line.join(" ")))?;
    let program = wide(program.as_os_str())?;
    let folder = wide(ready.folder.as_os_str())?;
    let around = around(&ready.env)?;

    let (its_input, input) = pipe()?;
    let (output, its_output) = pipe()?;
    let mut console: HPCON = 0;
    // SAFETY: both are open, and the console is written to what it is given.
    fine(unsafe {
        CreatePseudoConsole(
            shape(size),
            its_input.as_raw_handle(),
            its_output.as_raw_handle(),
            0,
            &raw mut console,
        )
    })?;
    let console = Console(console);
    let mut attributes = Attributes::of(&console)?;
    // SAFETY: zeros are "nothing said", and what is said is there until the call is over.
    let process = unsafe {
        let mut start: STARTUPINFOEXW = zeroed();
        start.StartupInfo.cb = length::<STARTUPINFOEXW>();
        // Else it would write to where this app does, when that is a file
        start.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
        let none: HANDLE = INVALID_HANDLE_VALUE;
        start.StartupInfo.hStdInput = none;
        start.StartupInfo.hStdOutput = none;
        start.StartupInfo.hStdError = none;
        start.lpAttributeList = attributes.0.as_mut_ptr().cast();
        let mut made: PROCESS_INFORMATION = zeroed();
        done(CreateProcessW(
            program.as_ptr(),
            line.as_mut_ptr(),
            null(),
            null(),
            0,
            EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT,
            around.as_ptr().cast(),
            folder.as_ptr(),
            (&raw const start).cast(),
            &raw mut made,
        ))?;
        drop(OwnedHandle::from_raw_handle(made.hThread));
        OwnedHandle::from_raw_handle(made.hProcess)
    };
    // The console has its own of these. Were they still open here, the output would never end
    drop((its_input, its_output));
    Ok(Started {
        input: Box::new(input),
        output: Box::new(output),
        errors: None,
        running: Running {
            process,
            job: Mutex::default(),
            console: Mutex::new(Some(console)),
            state: Mutex::default(),
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_part_of_a_line_stays_one_part() {
        for (part, wanted) in [
            ("a", "a"),
            ("", r#""""#),
            ("a b", r#""a b""#),
            (r"C:\a b\", r#""C:\a b\\""#),
            (r#"a"b"#, r#""a\"b""#),
            (r#"a\" & calc"#, r#""a\\\" & calc""#),
        ] {
            assert_eq!(quoted(part), wanted);
        }
    }

    #[test]
    fn programs_are_found_by_their_name() {
        assert!(found(OsStr::new("cmd")).unwrap().is_absolute());
        assert!(found(OsStr::new("cmd.exe")).is_ok());
        for wrong in ["okeru-none", ""] {
            assert!(found(OsStr::new(wrong)).is_err(), "{wrong}");
        }
    }
}
