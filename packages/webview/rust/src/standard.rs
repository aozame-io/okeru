//! The standard input and output, which lead to the window. They are taken away from everything else: what the maker prints would end up
//! between the frames, and a program that is begun from here would read what is for this one.
use std::fs::File;
use std::io;

#[cfg(unix)]
pub fn take() -> io::Result<(File, File)> {
    use std::os::fd::AsFd;
    unsafe extern "C" {
        fn dup2(from: i32, to: i32) -> i32;
    }
    let from = File::from(io::stdin().as_fd().try_clone_to_owned()?);
    let into = File::from(io::stdout().as_fd().try_clone_to_owned()?);
    let nothing = File::open("/dev/null")?;
    let put = |file: std::os::fd::BorrowedFd<'_>, at: i32| {
        use std::os::fd::AsRawFd;
        // SAFETY: both are open, and only these two numbers change what they lead to
        if unsafe { dup2(file.as_raw_fd(), at) } < 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    };
    put(nothing.as_fd(), 0)?;
    put(io::stderr().as_fd(), 1)?;
    Ok((from, into))
}

#[cfg(windows)]
pub fn take() -> io::Result<(File, File)> {
    use std::ffi::c_void;
    use std::os::windows::io::{AsHandle, AsRawHandle, IntoRawHandle};
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn SetStdHandle(which: u32, handle: *mut c_void) -> i32;
    }
    const INPUT: u32 = -10_i32 as u32;
    const OUTPUT: u32 = -11_i32 as u32;
    let from = File::from(io::stdin().as_handle().try_clone_to_owned()?);
    let into = File::from(io::stdout().as_handle().try_clone_to_owned()?);
    // It stays open as long as the program runs
    let nothing = File::open("NUL")?.into_raw_handle();
    // SAFETY: both handles stay open, and only what these two names lead to changes
    unsafe {
        if SetStdHandle(INPUT, nothing) == 0
            || SetStdHandle(OUTPUT, io::stderr().as_handle().as_raw_handle()) == 0
        {
            return Err(io::Error::last_os_error());
        }
    }
    Ok((from, into))
}

#[cfg(not(any(unix, windows)))]
pub fn take() -> io::Result<(File, File)> {
    Err(io::ErrorKind::Unsupported.into())
}
