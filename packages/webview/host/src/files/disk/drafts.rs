//! What a page writes bit by bit. It grows beside the file and takes its place in the end, so that a half-written file is never left.
use std::collections::HashMap;
use std::fs;
use std::io::{self, ErrorKind, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::Deserialize;

use super::reach::{Id, leads_to_another_computer};
use super::{Changed, Disk, doing};
use crate::files::beside;
use crate::host::answer::{Answer, failed, json};
use crate::names::DiskPath;

/// A page that begins more has forgotten to end them.
const MOST: usize = 64;

/// What a page asks, as `{"begin": {…}}`.
#[derive(Deserialize)]
#[serde(
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Step {
    Begin {
        path: DiskPath,
    },
    /// The bytes come with it, as they are.
    Add {
        number: usize,
    },
    /// `since`: as for `Writing`.
    Finish {
        number: usize,
        since: Option<u64>,
    },
    Drop {
        number: usize,
    },
}
struct Draft {
    path: DiskPath,
    /// Where that was in the beginning.
    real: PathBuf,
    beside: PathBuf,
    file: fs::File,
}
impl Draft {
    /// The page can see its name, and may have put something else there since, such as a link.
    fn is_there(&self) -> bool {
        // Windows would log in there, only to look
        !leads_to_another_computer(&self.beside)
            && Id::of(&self.beside).is_some_and(|there| Id::of_file(&self.file) == Some(there))
    }
}
impl Drop for Draft {
    fn drop(&mut self) {
        // It is not once it has taken the place of the file. This does not wait for the turn: a window that closes would stand still
        // while a large folder is copied, and nothing of others has this name
        if self.is_there() {
            let _ = fs::remove_file(&self.beside);
        }
    }
}
/// Of one window.
#[derive(Default)]
pub struct Drafts(Mutex<HashMap<usize, Arc<Mutex<Draft>>>>);
impl Drafts {
    fn all(&self) -> MutexGuard<'_, HashMap<usize, Arc<Mutex<Draft>>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
    /// The page that wrote them is gone.
    pub fn clear(&self) {
        self.all().clear();
    }
}
fn none() -> io::Error {
    io::Error::new(
        ErrorKind::InvalidInput,
        "nothing is being written by that number",
    )
}

impl Disk {
    pub fn draft(&self, step: Step, bytes: &[u8], drafts: &Drafts) -> Answer {
        let done = match step {
            Step::Begin { path } => self.begin(path, drafts).map(|number| json(&number)),
            Step::Add { number } => {
                let draft = drafts.all().get(&number).cloned();
                draft.ok_or_else(none).and_then(|draft| {
                    let mut draft = draft.lock().unwrap_or_else(PoisonError::into_inner);
                    draft.file.write_all(bytes).map(|()| json(&()))
                })
            }
            Step::Finish { number, since } => {
                let draft = drafts.all().remove(&number);
                draft
                    .ok_or_else(none)
                    .and_then(|draft| self.finish(&draft, since))
                    .map(Changed::told)
            }
            Step::Drop { number } => {
                drafts.all().remove(&number);
                Ok(json(&()))
            }
        };
        done.unwrap_or_else(|error| failed(&error))
    }
    pub(super) fn begin(&self, path: DiskPath, drafts: &Drafts) -> io::Result<usize> {
        /// A page that has been loaded again must not write into what the one before has begun.
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let _turn = self.reach.together();
        let real = self.reach.to_write(&path)?;
        if real.is_dir() {
            return Err(ErrorKind::IsADirectory.into());
        }
        let mut all = drafts.all();
        if all.len() >= MOST {
            return Err(io::Error::other(format!(
                "the page writes {MOST} files bit by bit already. End some first"
            )));
        }
        let beside = beside(&real);
        // Never through a link that somebody has put there
        let file = fs::File::create_new(&beside)?;
        // It may be there for long, and what others could not read they cannot read there either
        #[cfg(unix)]
        if let Ok(before) = fs::metadata(&real) {
            let _ = file.set_permissions(before.permissions());
        }
        let number = NEXT.fetch_add(1, Ordering::Relaxed);
        let draft = Draft {
            path,
            real,
            beside,
            file,
        };
        all.insert(number, Arc::new(Mutex::new(draft)));
        Ok(number)
    }
    fn finish(&self, draft: &Mutex<Draft>, since: Option<u64>) -> io::Result<Changed> {
        let draft = draft.lock().unwrap_or_else(PoisonError::into_inner);
        // It may take long, and nobody else should wait for it
        draft.file.sync_all()?;
        // Alone, for the page could put a link in the place of the draft until now
        let _turn = self.reach.alone();
        // The folder may have been moved since, or the person has taken it from the app
        let real = self.reach.to_write(&draft.path)?;
        if real != draft.real || !draft.is_there() {
            return Err(doing::moved());
        }
        Changed::unless(&real, since, || {
            if let Ok(before) = fs::metadata(&real) {
                draft.file.set_permissions(before.permissions())?;
            }
            fs::rename(&draft.beside, &real)
        })
    }
}
