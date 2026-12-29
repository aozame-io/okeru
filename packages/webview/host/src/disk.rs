//! Files and folders by where they are, for an app that says that it uses them (`--allow files`).
mod bin;
mod doing;
mod reach;
mod watch;

use crate::asked::{Answer, Given, answer, failed, json};
use crate::files::{FileNumber, Files, write_beside};
use crate::names::{DiskPath, EntryName};
use doing::About;
use reach::{Place, Reach, written};
use serde::Deserialize;
use std::collections::HashMap;
use std::fs;
use std::io::{self, ErrorKind};
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use wry::http::StatusCode;

pub use reach::Rules;

/// What a page asks. `do` says which of them it is.
#[derive(Deserialize)]
#[serde(
    tag = "do",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Question {
    List {
        path: DiskPath,
        deep: bool,
        skip: Vec<EntryName>,
    },
    About {
        path: DiskPath,
    },
    Read {
        path: DiskPath,
        from: u64,
        length: Option<u64>,
    },
    ReadAll {
        paths: Vec<DiskPath>,
    },
    MakeFolder {
        path: DiskPath,
    },
    Move {
        from: DiskPath,
        to: DiskPath,
        replace: bool,
    },
    Copy {
        from: DiskPath,
        to: DiskPath,
        replace: bool,
    },
    ThrowAway {
        path: DiskPath,
    },
    Delete {
        path: DiskPath,
    },
    Show {
        path: DiskPath,
    },
    Place {
        name: Place,
    },
    /// A file or a folder as the web has it.
    Handle {
        path: DiskPath,
        is_folder: bool,
    },
    /// Where a file or a folder is that the person has given to the page. From then on the page may use its path, too.
    Path {
        number: FileNumber,
        remember: bool,
    },
    Remembered,
    Forget {
        path: DiskPath,
    },
    Watch {
        path: DiskPath,
        skip: Vec<EntryName>,
    },
    Unwatch {
        number: usize,
    },
}
/// What is to be written comes with it, as it is.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Writing {
    path: DiskPath,
    append: bool,
    /// When it was written as the page has read it. If it has been written since, it stays as it is.
    since: Option<u64>,
}

/// The same for all windows of the app.
pub struct Disk {
    reach: Reach,
}
/// Of one window. It ends with it.
#[derive(Default)]
pub struct Watching(Mutex<HashMap<usize, watch::Watched>>);

impl Disk {
    /// `beside`: what belongs to the program. `kept`: where the app stores things.
    pub fn new(rules: Rules, beside: &Path, kept: &Path) -> Self {
        Self {
            reach: Reach::new(rules, beside, kept),
        }
    }
    /// Whether a file or a folder may be changed that the page has as a handle.
    pub fn is_touchable(&self, path: &Path) -> bool {
        self.reach.is_touchable(path)
    }
    /// `tell`: runs this in the page.
    pub fn answer(
        &self,
        asked: Question,
        files: &Files,
        watching: &Watching,
        tell: impl Fn(String) + Send + 'static,
    ) -> Answer {
        let done = match asked {
            Question::Watch { path, skip } => self.watch(&path, skip, watching, tell),
            Question::Unwatch { number } => {
                watching.all().remove(&number);
                Ok(json(&()))
            }
            Question::Read { path, from, length } => self.read(&path, from, length),
            Question::ReadAll { paths } => {
                doing::read_all(paths.iter().map(|path| self.reach.to_read(path))).map(bytes)
            }
            asked => self.say(asked, files),
        };
        done.unwrap_or_else(|error| failed(&error))
    }
    fn say(&self, asked: Question, files: &Files) -> io::Result<Answer> {
        let reach = &self.reach;
        match asked {
            Question::List { path, deep, skip } => {
                let folder = reach.to_read(&path)?;
                let follow = |path: &Path| {
                    let path = DiskPath::try_from(written(path)).ok()?;
                    fs::metadata(reach.to_read(&path).ok()?).ok()
                };
                return doing::list(&folder, deep, &skip, follow).map(|rows| json(&rows));
            }
            Question::About { path } => {
                let there = reach.to_read(&path)?;
                let is_link = fs::symlink_metadata(path.as_ref()).is_ok_and(|it| it.is_symlink());
                return Ok(json(&About::of(&fs::metadata(there)?, is_link)));
            }
            Question::MakeFolder { path } => fs::create_dir_all(reach.to_write(&path)?)?,
            Question::Move { from, to, replace } => {
                let (from, there) = (reach.itself(&from)?, reach.itself(&to)?);
                doing::rename(&from, &there, Path::new(to.as_ref()), replace)?;
            }
            Question::Copy { from, to, replace } => {
                doing::copy(&reach.to_read(&from)?, &reach.itself(&to)?, replace)?;
            }
            Question::ThrowAway { path } => bin::throw_away(&reach.itself(&path)?)?,
            Question::Delete { path } => doing::remove(&reach.itself(&path)?)?,
            Question::Show { path } => bin::show(&reach.to_read(&path)?)?,
            Question::Place { name } => {
                return Ok(json(&reach.place(name).map(|place| written(&place))));
            }
            Question::Handle { path, is_folder } => {
                let there = reach.to_read(&path)?;
                if fs::metadata(&there)?.is_dir() != is_folder {
                    return Err(if is_folder {
                        ErrorKind::NotADirectory.into()
                    } else {
                        ErrorKind::IsADirectory.into()
                    });
                }
                let is_for_reading = reach.to_write(&path).is_err();
                return Ok(json(&Given::by_path(files, &there, is_for_reading)));
            }
            Question::Path { number, remember } => {
                let (path, is_for_reading) = files.place(number)?;
                // Its path is no more than the handle was
                if !is_for_reading {
                    reach.choose(&path, remember)?;
                }
                return Ok(json(&written(&path)));
            }
            Question::Remembered => {
                let all = reach.remembered();
                let all: Vec<_> = all.iter().map(|path| written(path)).collect();
                return Ok(json(&all));
            }
            Question::Forget { path } => reach.forget(&path)?,
            // The others were answered before
            Question::Read { .. }
            | Question::ReadAll { .. }
            | Question::Watch { .. }
            | Question::Unwatch { .. } => {}
        }
        Ok(json(&()))
    }
    fn read(&self, path: &DiskPath, from: u64, length: Option<u64>) -> io::Result<Answer> {
        doing::read(&self.reach.to_read(path)?, from, length).map(bytes)
    }
    /// Gives when it was written, for the next time.
    pub fn write(&self, how: &Writing, all: &[u8]) -> Answer {
        let write = || {
            let path = self.reach.to_write(&how.path)?;
            let before = fs::metadata(&path);
            if before.as_ref().is_ok_and(fs::Metadata::is_dir) {
                return Err(ErrorKind::IsADirectory.into());
            }
            if let Some(since) = how.since
                && before
                    .as_ref()
                    .map_or(0, |about| About::of(about, false).modified)
                    != since
            {
                return Ok(None);
            }
            if how.append {
                doing::append(&path, all)?;
            } else {
                write_beside(&path, all)?;
            }
            Ok(Some(About::of(&fs::metadata(path)?, false).modified))
        };
        match write() {
            Ok(Some(at)) => json(&at),
            Ok(None) => answer(
                StatusCode::PRECONDITION_FAILED,
                "text/plain",
                b"the file has been written by another app since".to_vec(),
            ),
            Err(error) => failed(&error),
        }
    }
    fn watch(
        &self,
        path: &DiskPath,
        skip: Vec<EntryName>,
        watching: &Watching,
        tell: impl Fn(String) + Send + 'static,
    ) -> io::Result<Answer> {
        /// A page that has been loaded again must not take the changes of the one before for its own.
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let folder = self.reach.to_read(path)?;
        let number = NEXT.fetch_add(1, Ordering::Relaxed);
        let watched = watch::watch(&folder, skip, move |news| {
            if let Ok(news) = serde_json::to_string(&news) {
                tell(format!("okeruDisk({number}, {news})"));
            }
        })?;
        watching.all().insert(number, watched);
        Ok(json(&number))
    }
}
fn bytes(all: Vec<u8>) -> Answer {
    answer(StatusCode::OK, "application/octet-stream", all)
}
impl Watching {
    fn all(&self) -> std::sync::MutexGuard<'_, HashMap<usize, watch::Watched>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}
/// More threads than these are not made, however much the page asks for at once.
const THREADS: usize = 32;
/// In a thread of its own: a large folder must not hold up what the page asks besides.
pub fn run(task: impl FnOnce() + Send + 'static) {
    static RUNNING: AtomicUsize = AtomicUsize::new(0);
    struct Place;
    impl Drop for Place {
        fn drop(&mut self) {
            RUNNING.fetch_sub(1, Ordering::Relaxed);
        }
    }
    let place = Place;
    if RUNNING.fetch_add(1, Ordering::Relaxed) < THREADS {
        std::thread::spawn(move || {
            let _place = place;
            task();
        });
    } else {
        drop(place);
        crate::workers::run(task);
    }
}
pub type Shared = Arc<Disk>;

#[cfg(test)]
mod tests;
