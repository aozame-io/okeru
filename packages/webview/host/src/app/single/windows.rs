//! A named pipe. Only this person can write into it, which is what Windows does when nothing else is said.
use std::fs::{File, OpenOptions};
use std::hash::{DefaultHasher, Hash as _, Hasher as _};
use std::os::windows::fs::OpenOptionsExt as _;
use std::os::windows::io::{AsRawHandle as _, FromRawHandle as _};
use std::path::{Path, PathBuf};
use std::{io, mem, process};

use windows::Win32::Foundation::{ERROR_NO_DATA, ERROR_PIPE_CONNECTED, HANDLE, WIN32_ERROR};
use windows::Win32::Storage::FileSystem::{
    FILE_FLAG_FIRST_PIPE_INSTANCE, FILE_FLAGS_AND_ATTRIBUTES, PIPE_ACCESS_DUPLEX,
    SECURITY_IDENTIFICATION,
};
use windows::Win32::System::Pipes::{
    ConnectNamedPipe, CreateNamedPipeW, GetNamedPipeServerProcessId, GetNamedPipeServerSessionId,
    PIPE_READMODE_BYTE, PIPE_REJECT_REMOTE_CLIENTS, PIPE_TYPE_BYTE, PIPE_UNLIMITED_INSTANCES,
    PIPE_WAIT,
};
use windows::Win32::System::RemoteDesktop::ProcessIdToSessionId;
use windows::Win32::UI::WindowsAndMessaging::AllowSetForegroundWindow;
use windows::core::HSTRING;

use crate::names::AppId;

pub struct Door {
    place: PathBuf,
    /// For whoever comes next.
    waiting: File,
}

/// The desktop that this program is on: one person may be logged in twice, and each desktop gets its own app.
fn session() -> u32 {
    let mut session = 0;
    // SAFETY: it writes one number into the place that it is given.
    let _ = unsafe { ProcessIdToSessionId(process::id(), &raw mut session) };
    session
}

/// All people of a computer share the names of pipes, so the folder of this person is in it.
pub fn place(id: &AppId, folder: &Path) -> PathBuf {
    let mut hasher = DefaultHasher::new();
    folder.hash(&mut hasher);
    let (own, id) = (hasher.finish(), id.as_str());
    format!(r"\\.\pipe\{id}-{}-{own:016x}", session()).into()
}

fn handle(pipe: &File) -> HANDLE {
    HANDLE(pipe.as_raw_handle())
}

pub fn knock(place: &Path) -> io::Result<File> {
    let mut options = OpenOptions::new();
    options.read(true).write(true);
    // Whoever is at the other end may know who this is, and may not act as this person
    let pipe = options
        .security_qos_flags(SECURITY_IDENTIFICATION.0)
        .open(place)?;
    let (mut program, mut other) = (0, 0);
    // SAFETY: the pipe is open for as long as this runs, and each writes one number into the place that it is given.
    unsafe {
        GetNamedPipeServerSessionId(handle(&pipe), &raw mut other)?;
        GetNamedPipeServerProcessId(handle(&pipe), &raw mut program)?;
    }
    if other != session() {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    // Windows lets only the program come to the front that the person has just opened, or one that this one names
    // SAFETY: it takes a number.
    let _ = unsafe { AllowSetForegroundWindow(program) };
    Ok(pipe)
}

fn pipe(place: &Path, more: FILE_FLAGS_AND_ATTRIBUTES) -> io::Result<File> {
    // SAFETY: the name lives until the call is over, and nothing else is pointed to.
    let pipe = unsafe {
        CreateNamedPipeW(
            &HSTRING::from(place),
            PIPE_ACCESS_DUPLEX | more,
            PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
            PIPE_UNLIMITED_INSTANCES,
            4096,
            4096,
            0,
            None,
        )
    };
    if pipe.is_invalid() {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: it was made just now, and nobody else has it.
    Ok(unsafe { File::from_raw_handle(pipe.0) })
}

impl Door {
    /// Nothing when somebody else has it.
    pub fn open(place: &Path) -> io::Result<Option<Self>> {
        match pipe(place, FILE_FLAG_FIRST_PIPE_INSTANCE) {
            Ok(waiting) => Ok(Some(Self {
                place: place.to_owned(),
                waiting,
            })),
            Err(error) if error.kind() == io::ErrorKind::PermissionDenied => Ok(None),
            Err(error) => Err(error),
        }
    }

    pub fn next(&mut self) -> io::Result<File> {
        // SAFETY: the pipe is open for as long as this runs.
        if let Err(error) = unsafe { ConnectNamedPipe(handle(&self.waiting), None) } {
            // Whoever knocked was faster, or has already left again
            let is_there = [ERROR_PIPE_CONNECTED, ERROR_NO_DATA];
            if !is_there
                .map(WIN32_ERROR::to_hresult)
                .contains(&error.code())
            {
                return Err(error.into());
            }
        }
        let next = pipe(&self.place, FILE_FLAGS_AND_ATTRIBUTES(0))?;
        Ok(mem::replace(&mut self.waiting, next))
    }
}
