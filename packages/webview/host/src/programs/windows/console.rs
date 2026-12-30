//! A terminal of Windows.
use std::ffi::{OsStr, c_void};
use std::io;
use std::io::{Error, pipe};
use std::mem::zeroed;
use std::os::windows::io::{AsRawHandle as _, FromRawHandle as _, OwnedHandle};
use std::path::Path;
use std::ptr::{null, null_mut};
use std::sync::Mutex;

use windows_sys::Win32::Foundation::{HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Console::{COORD, ClosePseudoConsole, CreatePseudoConsole, HPCON};
use windows_sys::Win32::System::Threading::{
    CREATE_UNICODE_ENVIRONMENT, CreateProcessW, DeleteProcThreadAttributeList,
    EXTENDED_STARTUPINFO_PRESENT, InitializeProcThreadAttributeList,
    PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, PROCESS_INFORMATION, STARTF_USESTDHANDLES, STARTUPINFOEXW,
    UpdateProcThreadAttribute,
};

use super::words::{around, quoted, wide};
use super::{Running, done, length};
use crate::programs::Size;
use crate::programs::start::{Ready, Started};

/// A pseudo console, which closes only once.
pub(super) struct Console(pub(super) HPCON);

impl Drop for Console {
    fn drop(&mut self) {
        // SAFETY: it is open, as only this closes it. On an old Windows it waits until all was read, and somebody reads until the end.
        unsafe { ClosePseudoConsole(self.0) };
    }
}

/// What newer functions of Windows give: less than 0 when they fail.
pub(super) fn fine(answer: i32) -> io::Result<()> {
    if answer < 0 {
        Err(Error::from_raw_os_error(answer))
    } else {
        Ok(())
    }
}

pub(super) fn shape(size: Size) -> COORD {
    COORD {
        X: size.columns.into(),
        Y: size.rows.into(),
    }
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

pub(super) fn in_console(program: &Path, ready: &Ready, size: Size) -> io::Result<Started> {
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
