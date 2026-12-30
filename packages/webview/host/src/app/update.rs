//! A newer version of the app. Its maker has signed it with a key that nobody else has (`src/update/sign.ts`), and nothing is put in that
//! this key does not fit: not from the server, not from the network, and not what lies on this computer. There is no way around it.
#[cfg(unix)]
mod finish;
#[cfg(windows)]
#[path = "update/windows.rs"]
mod place;
#[cfg(target_os = "linux")]
#[path = "update/linux.rs"]
mod place;
#[cfg(target_os = "macos")]
#[path = "update/macos.rs"]
mod place;
mod signed;
use std::ffi::OsStr;
#[cfg(windows)]
use std::fs::File;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;
use std::{fs, io};

#[cfg(unix)]
pub use finish::Finishing;
#[cfg(unix)]
use finish::{FINISH, REOPEN};
use signed::{MOST_TOLD, check_file, is_newer, other, release_in};
pub use signed::{Newer, Source};
#[cfg(windows)]
use signed::{Release, check_opened};

use crate::app::about::About;
use crate::names::{AppId, UpdateFile};

/// In the folder with what is newer.
const TOLD: &str = "update.json";
const TRIED: &str = "tried";
/// The app does not end by itself again and again for a version that cannot be put in.
const REST: Duration = Duration::from_hours(24);

/// Every system has this program, or the package for Linux asks for it. A part of our own would make each window much larger, also of the
/// apps that never look for a newer version. `into`: a file, or else it gives what came.
fn fetch(address: &str, into: Option<&Path>, most: u64) -> io::Result<Vec<u8>> {
    let program = if cfg!(windows) {
        let system = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        PathBuf::from(system).join("System32\\curl.exe")
    } else {
        "/usr/bin/curl".into()
    };
    let mut command = Command::new(program);
    // What a person has set for the program is not for the app, and only counts when this does not come first
    command.args(["-q", "--silent", "--show-error", "--fail", "--globoff"]);
    command.args(["--proto", "=https", "--proto-redir", "=https"]);
    command.args(["--location", "--max-redirs", "5", "--connect-timeout", "30"]);
    // One that stands still for a minute does not come any more
    command.args(["--speed-limit", "1", "--speed-time", "60"]);
    command.args(["--max-filesize", &most.to_string(), "--url", address]);
    if let Some(path) = into {
        command.arg("--output").arg(path);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
        // As the browsers do it, when the server that knows of certificates taken back cannot be reached
        command.arg("--ssl-revoke-best-effort");
    }
    command.stdin(Stdio::null());
    let said = command.output()?;
    if !said.status.success() {
        let why = String::from_utf8_lossy(&said.stderr);
        return Err(other(format!("{address}: {}", why.trim())));
    }
    Ok(said.stdout)
}

/// Whether this person can write there without asking anybody.
fn is_open(folder: &Path) -> bool {
    let probe = folder.join(format!(".okeru-{}", std::process::id()));
    let made = fs::create_dir(&probe).is_ok();
    made && fs::remove_dir(&probe).is_ok()
}

struct Found {
    newer: Newer,
    #[cfg(windows)]
    path: PathBuf,
    #[cfg(windows)]
    release: Release,
}
/// The one of an app that says where its newer versions are.
pub struct Updates {
    about: Arc<About>,
    source: Source,
    beside: PathBuf,
    /// Where the newer version waits. What the person has made is in the folder above it.
    folder: PathBuf,
    found: Mutex<Option<Found>>,
    looking: Mutex<()>,
}
impl Updates {
    pub fn new(about: &Arc<About>, beside: &Path, folder: &Path) -> Option<Self> {
        Some(Self {
            source: about.update.clone()?,
            about: about.clone(),
            beside: beside.to_owned(),
            folder: folder.join("okeru-update"),
            found: Mutex::default(),
            looking: Mutex::default(),
        })
    }
    fn found(&self) -> MutexGuard<'_, Option<Found>> {
        self.found.lock().unwrap_or_else(PoisonError::into_inner)
    }
    pub fn is_ready(&self) -> bool {
        self.found().is_some()
    }
    /// Gets the newer version onto this computer, when there is one. All windows ask, and only one gets it.
    pub fn look(&self) -> io::Result<Option<Newer>> {
        let _only = self.looking.lock().unwrap_or_else(PoisonError::into_inner);
        place::may(&self.about.id, &self.beside)?;
        let at = |name: &UpdateFile| format!("{}/{}", self.source.from.as_ref(), name.as_ref());
        let text = fetch(&at(&self.source.file), None, MOST_TOLD)?;
        let release = release_in(&text, &self.source, &self.about.id)?;
        let version = release.version.as_ref();
        if !is_newer(self.about.version.as_ref(), version)? {
            let mut found = self.found();
            *found = None;
            let _ = fs::remove_dir_all(&self.folder);
            return Ok(None);
        }
        let known = self.found().as_ref().map(|found| found.newer.clone());
        if let Some(known) = known.filter(|known| known.version == version) {
            return Ok(Some(known));
        }
        let path = self.folder.join(release.file.as_ref());
        fs::create_dir_all(&self.folder)?;
        if check_file(&path, &release, &self.source).is_err() {
            // The app may have been opened twice
            let part = self.folder.join(format!("{}.part", std::process::id()));
            let got = fetch(&at(&release.file), Some(&part), release.size)
                .and_then(|_| check_file(&part, &release, &self.source))
                .and_then(|()| fs::rename(&part, &path));
            if got.is_err() {
                let _ = fs::remove_file(&part);
            }
            got?;
        }
        let newer = Newer {
            version: version.to_owned(),
            tried: self.was_tried(version),
        };
        // Until now, the one that was found before could still be put in
        let mut found = self.found();
        fs::write(self.folder.join(TOLD), &text)?;
        let stay = [
            OsStr::new(release.file.as_ref()),
            TOLD.as_ref(),
            TRIED.as_ref(),
        ];
        for entry in fs::read_dir(&self.folder)?.flatten() {
            if !stay.contains(&entry.file_name().as_os_str()) {
                let _ = fs::remove_file(entry.path());
            }
        }
        *found = Some(Found {
            newer: newer.clone(),
            #[cfg(windows)]
            path,
            #[cfg(windows)]
            release,
        });
        Ok(Some(newer))
    }
    fn was_tried(&self, version: &str) -> bool {
        let path = self.folder.join(TRIED);
        let age = fs::metadata(&path).and_then(|about| about.modified());
        let is_new = age.is_ok_and(|at| at.elapsed().is_ok_and(|age| age < REST));
        is_new && fs::read_to_string(path).is_ok_and(|tried| tried == version)
    }
    /// Begins what puts the newer version in, once this program has ended. `reopens`: the person wants to go on with it. Otherwise it is only
    /// done when the system asks nobody for a password, as whoever closes an app expects no question.
    pub fn install(&self, reopens: bool) -> io::Result<()> {
        let found = self.found();
        let Some(found) = &*found else {
            return Ok(());
        };
        if !reopens && (found.newer.tried || !place::is_quiet(&self.beside)) {
            return Ok(());
        }
        fs::write(self.folder.join(TRIED), &found.newer.version)?;
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            const FILE_SHARE_READ: u32 = 1;
            // It has lain there since it came. While it is held like this, nobody can lay another one there
            let held = File::options()
                .read(true)
                .share_mode(FILE_SHARE_READ)
                .open(&found.path)?;
            check_opened(&held, &found.release, &self.source)?;
            // It waits until the program can be replaced, and opens it again (`src/installer/setup.nsi`)
            let mut setup = Command::new(&found.path);
            setup.args(["/S", "/UPDATE"]);
            if reopens {
                setup.arg("/REOPEN");
            }
            setup.spawn()?;
        }
        #[cfg(not(windows))]
        {
            let mut again = Command::new(std::env::current_exe()?);
            again.arg(FINISH).arg(self.folder.join(TOLD));
            if reopens {
                again.arg(REOPEN);
            }
            #[expect(
                clippy::mem_forget,
                reason = "it reads until this program has ended, and with it all that it holds"
            )]
            std::mem::forget(again.stdin(Stdio::piped()).spawn()?);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests;
