//! Programs on macOS and Linux. Each has a session of its own, by which what it has begun itself is found when it is stopped.
use std::fs::File;
use std::io;
use std::io::{Error, Read};
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::os::unix::process::CommandExt;
use std::process::{Child, Command, Stdio};
use std::ptr::null_mut;
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use super::start::{Ready, Started};
use super::family::{Family, One};
use super::{GRACE, Size};

/// `ioctl` takes it with more bits than a Mac writes it with.
#[cfg(target_os = "macos")]
const CLAIM: libc::c_ulong = libc::TIOCSCTTY as libc::c_ulong;
#[cfg(not(target_os = "macos"))]
const CLAIM: libc::Ioctl = libc::TIOCSCTTY;

#[derive(Default)]
struct State {
    /// Its number may stand for another program from now on.
    is_gone: bool,
    is_stopping: bool,
    /// Nothing is left of what it has begun.
    is_clear: bool,
}
pub struct Running {
    /// It leads its session.
    own: One,
    child: Mutex<Child>,
    state: Mutex<State>,
    changed: Condvar,
    terminal: Mutex<Option<File>>,
}

fn locked<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}
fn done(answer: libc::c_int) -> io::Result<libc::c_int> {
    if answer < 0 {
        Err(Error::last_os_error())
    } else {
        Ok(answer)
    }
}
fn shape(size: Size) -> libc::winsize {
    libc::winsize {
        ws_row: size.rows.into(),
        ws_col: size.columns.into(),
        ws_xpixel: 0,
        ws_ypixel: 0,
    }
}

/// The side of whoever shows it, and that of the program.
fn terminal(size: Size) -> io::Result<(File, OwnedFd)> {
    let (mut ours, mut its) = (-1, -1);
    let mut shape = shape(size);
    // SAFETY: it writes the two numbers, and reads the size. The others may be left out.
    done(unsafe {
        libc::openpty(
            &raw mut ours,
            &raw mut its,
            null_mut(),
            null_mut(),
            &raw mut shape,
        )
    })?;
    // SAFETY: they were made just now, and nobody else has them.
    let (ours, its) = unsafe { (OwnedFd::from_raw_fd(ours), OwnedFd::from_raw_fd(its)) };
    for one in [&ours, &its] {
        // Other programs that begin now must not hold it open
        // SAFETY: it is open.
        done(unsafe { libc::fcntl(one.as_raw_fd(), libc::F_SETFD, libc::FD_CLOEXEC) })?;
    }
    // The backspace key then takes a whole letter from a line, and not only its last byte
    // SAFETY: it is open, and `tcgetattr` fills the settings before they are looked at.
    unsafe {
        let mut settings: libc::termios = std::mem::zeroed();
        done(libc::tcgetattr(its.as_raw_fd(), &raw mut settings))?;
        settings.c_iflag |= libc::IUTF8;
        done(libc::tcsetattr(
            its.as_raw_fd(),
            libc::TCSANOW,
            &raw const settings,
        ))?;
    }
    Ok((ours.into(), its))
}

/// What runs between fork and exec: a session of its own, and signals as they are at first. An app that was begun with `&` in a script has
/// been told to pass over Ctrl+C, and its programs would do so too.
fn begins_anew() -> io::Result<()> {
    for signal in [
        libc::SIGHUP,
        libc::SIGINT,
        libc::SIGQUIT,
        libc::SIGTERM,
        libc::SIGCHLD,
        libc::SIGTSTP,
        libc::SIGTTIN,
        libc::SIGTTOU,
    ] {
        // SAFETY: it may be called between fork and exec, and nothing of this app is called by it.
        unsafe { libc::signal(signal, libc::SIG_DFL) };
    }
    // SAFETY: as above, and it takes nothing.
    done(unsafe { libc::setsid() }).map(drop)
}

pub fn start(ready: &Ready) -> io::Result<Started> {
    let mut command = Command::new(&ready.program);
    command
        .args(&ready.args)
        .current_dir(&ready.folder)
        .envs(ready.env.iter().map(|(name, value)| (name, value)));
    if let Some(size) = ready.terminal {
        let (ours, its) = terminal(size)?;
        command
            .stdin(Stdio::from(its.try_clone()?))
            .stdout(Stdio::from(its.try_clone()?))
            .stderr(Stdio::from(its));
        // SAFETY: both may be called between fork and exec, and nothing else is done there.
        unsafe {
            command.pre_exec(|| {
                begins_anew()?;
                done(libc::ioctl(0, CLAIM, 0))?;
                Ok(())
            });
        }
        let child = command.spawn()?;
        let (input, output) = (ours.try_clone()?, ours.try_clone()?);
        return Ok(Started {
            input: Box::new(input),
            output: Box::new(Patient(output)),
            errors: None,
            running: Running::of(child, Some(ours)),
        });
    }
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    // SAFETY: it may be called between fork and exec, and nothing else is done there.
    unsafe { command.pre_exec(begins_anew) };
    let mut child = command.spawn()?;
    let (Some(input), Some(output), Some(errors)) =
        (child.stdin.take(), child.stdout.take(), child.stderr.take())
    else {
        return Err(Error::other("the program has no input or output"));
    };
    Ok(Started {
        input: Box::new(input),
        output: Box::new(output),
        errors: Some(Box::new(errors)),
        running: Running::of(child, None),
    })
}

/// A terminal. When the shell has ended, what it left behind may hold it open for ever, so from time to time this looks up (`TimedOut`), and
/// whoever reads can see that nobody wants any more.
struct Patient(File);
impl Read for Patient {
    fn read(&mut self, into: &mut [u8]) -> io::Result<usize> {
        const LONG: libc::c_int = 500;
        let mut one = libc::pollfd {
            fd: self.0.as_raw_fd(),
            events: libc::POLLIN,
            revents: 0,
        };
        // SAFETY: it is one, and it is open.
        match done(unsafe { libc::poll(&raw mut one, 1, LONG) })? {
            0 => Err(io::ErrorKind::TimedOut.into()),
            _ => self.0.read(into),
        }
    }
}

impl Running {
    fn of(child: Child, terminal: Option<File>) -> Self {
        Self {
            own: One::now(child.id().cast_signed()),
            child: Mutex::new(child),
            state: Mutex::default(),
            changed: Condvar::new(),
            terminal: Mutex::new(terminal),
        }
    }
    /// Asks it and all that it has begun to end, and makes them end when they do not. What passes over the first is ended too: whether that is
    /// meant to stay (`nohup`) or a server that reads its settings again, nobody can tell.
    pub fn stop(self: &Arc<Self>) {
        // A shell passes over SIGTERM. SIGHUP is what it gets when its window closes
        let first = if locked(&self.terminal).is_some() {
            libc::SIGHUP
        } else {
            libc::SIGTERM
        };
        let mut state = locked(&self.state);
        if state.is_gone || state.is_stopping {
            return;
        }
        state.is_stopping = true;
        // The program itself is not gone yet, so its number is still its own
        let mut family = Family::of(self.own);
        family.signal(first);
        drop(state);
        let own = self.clone();
        std::thread::spawn(move || {
            const PAUSE: Duration = Duration::from_millis(30);
            /// For those that were begun in the very last moment. What not even this ends belongs to somebody else, such as with `sudo`.
            const LAST: Duration = Duration::from_millis(500);
            let patience = Instant::now() + GRACE;
            loop {
                family.look_again();
                let now = Instant::now();
                if family.is_gone() || now > patience + LAST {
                    break;
                }
                if now > patience {
                    family.signal(libc::SIGKILL);
                }
                std::thread::sleep(PAUSE);
            }
            locked(&own.state).is_clear = true;
            own.changed.notify_all();
        });
    }
    /// Until it has ended. Gives its code, or nothing when it was stopped.
    pub fn wait(&self) -> Option<i64> {
        loop {
            // SAFETY: it fills what it is given. The program can still be sent signals after this, for it is not gone yet (`WNOWAIT`).
            let answer = unsafe {
                let mut about: libc::siginfo_t = std::mem::zeroed();
                libc::waitid(
                    libc::P_PID,
                    self.own.number.cast_unsigned(),
                    &raw mut about,
                    libc::WEXITED | libc::WNOWAIT,
                )
            };
            if answer == 0 || Error::last_os_error().kind() != io::ErrorKind::Interrupted {
                break;
            }
        }
        let mut state = locked(&self.state);
        let status = locked(&self.child).wait();
        state.is_gone = true;
        if state.is_stopping {
            let clear = |state: &mut State| !state.is_clear;
            drop(self.changed.wait_while(state, clear));
        }
        status.ok()?.code().map(Into::into)
    }
    /// The terminal closes, and what the shell has left in it is told so.
    pub fn let_go(&self) {
        locked(&self.terminal).take();
    }
    pub fn resize(&self, size: Size) -> io::Result<()> {
        let terminal = locked(&self.terminal);
        let Some(terminal) = &*terminal else {
            return Err(io::ErrorKind::InvalidInput.into());
        };
        let shape = shape(size);
        // SAFETY: it is open, and the size is only read.
        done(unsafe { libc::ioctl(terminal.as_raw_fd(), libc::TIOCSWINSZ, &raw const shape) })?;
        Ok(())
    }
}
