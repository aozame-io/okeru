//! The standard input and output, which lead to the window. They are taken away from everything else: what the maker prints would end up
//! between the frames, and a program that is begun from here would read what is for this one.
use std::fs::File;
use std::io;
#[cfg(unix)]
use std::os::fd::BorrowedFd;

#[cfg(unix)]
pub fn take() -> io::Result<(File, File)> {
    use std::os::fd::AsFd as _;
    unsafe extern "C" {
        fn dup2(from: i32, to: i32) -> i32;
    }
    let from = File::from(io::stdin().as_fd().try_clone_to_owned()?);
    let into = File::from(io::stdout().as_fd().try_clone_to_owned()?);
    let nothing = File::open("/dev/null")?;
    let put = |file: BorrowedFd<'_>, at: i32| {
        use std::os::fd::AsRawFd as _;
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
    use std::os::windows::io::{AsHandle as _, AsRawHandle as _, IntoRawHandle as _};
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn SetHandleInformation(handle: *mut c_void, which: u32, what: u32) -> i32;
        fn SetStdHandle(which: u32, handle: *mut c_void) -> i32;
    }
    // What C has of its own, for a library that is written in it
    unsafe extern "C" {
        fn _open_osfhandle(handle: isize, how: i32) -> i32;
        fn _dup2(from: i32, to: i32) -> i32;
    }
    const INPUT: u32 = (-10_i32).cast_unsigned();
    const OUTPUT: u32 = (-11_i32).cast_unsigned();
    const INHERIT: u32 = 1;
    let from = File::from(io::stdin().as_handle().try_clone_to_owned()?);
    let into = File::from(io::stdout().as_handle().try_clone_to_owned()?);
    // These stay open as long as the program runs
    let nothing = || {
        let file = File::options().read(true).write(true).open("NUL")?;
        io::Result::Ok(file.into_raw_handle())
    };
    let (input, spare) = (nothing()?, nothing()?);
    // SAFETY: all handles are open, and only what the two names and the two numbers lead to changes. `from` and `into` are others
    unsafe {
        // A program that is begun from here would keep them open after this one has ended
        SetHandleInformation(io::stdin().as_raw_handle(), INHERIT, 0);
        SetHandleInformation(io::stdout().as_raw_handle(), INHERIT, 0);
        let spare = _open_osfhandle(spare as isize, 0);
        if spare >= 0 {
            _dup2(spare, 0);
            _dup2(spare, 1);
        }
        if SetStdHandle(INPUT, input) == 0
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
