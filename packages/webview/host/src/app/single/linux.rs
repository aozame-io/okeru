//! A socket that only this person can reach.
use std::fs::{File, TryLockError};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::{env, fs, io};

use crate::names::AppId;

pub struct Door {
    listener: UnixListener,
    /// Locked for as long as the app runs, however it ends. The socket itself stays when an app is stopped.
    _lock: File,
}

/// `folder` is for a system without a folder for this.
pub fn place(id: &AppId, folder: &Path) -> PathBuf {
    let own = env::var_os("XDG_RUNTIME_DIR").map(PathBuf::from);
    own.filter(|own| own.is_dir()).map_or_else(
        || folder.join("open.sock"),
        |own| own.join(format!("{}.sock", id.as_str())),
    )
}

pub fn knock(place: &Path) -> io::Result<UnixStream> {
    UnixStream::connect(place)
}

impl Door {
    /// Nothing when somebody else has it.
    pub fn open(place: &Path) -> io::Result<Option<Self>> {
        if let Some(folder) = place.parent() {
            fs::create_dir_all(folder)?;
        }
        let lock = File::create(place.with_extension("lock"))?;
        match lock.try_lock() {
            Err(TryLockError::WouldBlock) => return Ok(None),
            Err(TryLockError::Error(error)) => return Err(error),
            Ok(()) => {}
        }
        // Nobody has the lock, so it is left from one that was stopped
        let _ = fs::remove_file(place);
        let listener = UnixListener::bind(place)?;
        Ok(Some(Self {
            listener,
            _lock: lock,
        }))
    }

    #[expect(clippy::needless_pass_by_ref_mut, reason = "on Windows it changes")]
    pub fn next(&mut self) -> io::Result<UnixStream> {
        self.listener.accept().map(|(stream, _)| stream)
    }
}
