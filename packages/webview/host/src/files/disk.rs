//! Files and folders by where they are, for an app that says that it uses them (`--allow files`).
mod bin;
pub use bin::show;
mod doing;
mod drafts;
mod reach;
mod watch;

use std::collections::HashMap;
use std::fs;
use std::io::{self, ErrorKind};
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, PoisonError, RwLockReadGuard, RwLockWriteGuard};

use doing::About;
pub use doing::Read;
pub use drafts::{Drafts, Step};
use reach::{Place, Reach, is_still, written};
pub use reach::{Rules, leads_to_another_computer, settled};
use serde::Deserialize;
use wry::http::StatusCode;

use crate::files::{FileNumber, Files, Handle, write_beside};
use crate::host::answer::{Answer, answer, failed, json};
use crate::host::asked::{Given, Range};
use crate::names::{DiskPath, EntryName};

/// What a page asks, as `{"list": {…}}`. With the name among the rest instead, the program would be larger.
#[derive(Deserialize)]
#[serde(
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
    Remembered {},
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

/// A page has no use for more at once, and each takes some of what the system has for all apps.
const MOST_WATCHED: usize = 64;

/// The same for all windows of the app.
pub struct Disk {
    reach: Arc<Reach>,
}
/// Of one window. It ends with it.
#[derive(Default)]
pub struct Watching(Mutex<HashMap<usize, watch::Watched>>);

impl Disk {
    /// `beside`: what belongs to the program. `kept`: where the app stores things.
    pub fn new(rules: Rules, beside: &Path, kept: &Path) -> Self {
        Self {
            reach: Arc::new(Reach::new(rules, beside, kept)),
        }
    }
    /// To be held from the look at a handle until it has been used.
    pub fn together(&self) -> RwLockReadGuard<'_, ()> {
        self.reach.together()
    }
    /// Whether a file or a folder may be changed that the page has as a handle.
    pub fn may_change(&self, path: &Path, is_going: bool) -> bool {
        self.reach.may_change(path, is_going)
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
                doing::read_all(paths.iter().map(|path| self.open(path))).map(bytes)
            }
            Question::List { path, deep, skip } => self.list(&path, deep, &skip),
            Question::Move { from, to, replace } => self.go(&from, &to, replace),
            Question::Copy { from, to, replace } => self.copy(&from, &to, replace),
            Question::ThrowAway { path } => self.throw_away(&path),
            asked @ (Question::About { .. }
            | Question::MakeFolder { .. }
            | Question::Delete { .. }
            | Question::Show { .. }
            | Question::Place { .. }
            | Question::Handle { .. }
            | Question::Path { .. }
            | Question::Remembered {}
            | Question::Forget { .. }) => self.say(asked, files),
        };
        done.unwrap_or_else(|error| failed(&error))
    }
    fn list(&self, path: &DiskPath, deep: bool, skip: &[EntryName]) -> io::Result<Answer> {
        let reach = &self.reach;
        let turn = reach.together();
        let folder = reach.to_read(path)?;
        drop(turn);
        let open = |folder: &Path| {
            let _turn = reach.together();
            if !is_still(folder) {
                return Err(doing::moved());
            }
            fs::read_dir(folder)
        };
        let follow = |path: &Path| {
            let _turn = reach.together();
            let path = DiskPath::try_from(written(path)).ok()?;
            fs::metadata(reach.to_read(&path).ok()?).ok()
        };
        doing::list(&folder, deep, skip, open, follow).map(|rows| json(&rows))
    }
    fn go(&self, from: &DiskPath, to: &DiskPath, replace: bool) -> io::Result<Answer> {
        let turn = self.reach.alone();
        let (there, here) = (self.reach.itself(to)?, self.reach.itself(from)?);
        let is_done = doing::rename(&here, &there, Path::new(to.as_ref()), replace)?;
        drop(turn);
        if !is_done {
            doing::copy(&self.reach, &here, &there, replace)?;
            let _turn = self.reach.together();
            if !here.parent().is_some_and(is_still) {
                return Err(doing::moved());
            }
            doing::remove(&here)?;
        }
        Ok(json(&()))
    }
    fn copy(&self, from: &DiskPath, to: &DiskPath, replace: bool) -> io::Result<Answer> {
        let turn = self.reach.together();
        let (from, to) = (self.reach.to_read(from)?, self.reach.itself(to)?);
        drop(turn);
        doing::copy(&self.reach, &from, &to, replace)?;
        Ok(json(&()))
    }
    fn throw_away(&self, path: &DiskPath) -> io::Result<Answer> {
        // The bin may be where the page can write, and a link goes there as it is. Windows gives it a name that nobody knows before, and
        // may ask the person, for which nobody else should wait
        let (_alone, _together);
        if cfg!(windows) {
            _together = self.reach.together();
        } else {
            _alone = self.reach.alone();
        }
        bin::throw_away(&self.reach.itself(path)?)?;
        Ok(json(&()))
    }
    fn open(&self, path: &DiskPath) -> io::Result<(fs::File, u64)> {
        let _turn = self.reach.together();
        doing::open(&self.reach.to_read(path)?)
    }
    fn say(&self, asked: Question, files: &Files) -> io::Result<Answer> {
        let reach = &self.reach;
        let _turn = reach.together();
        match asked {
            Question::About { path } => {
                let there = reach.to_read(&path)?;
                let is_link = fs::symlink_metadata(path.as_ref()).is_ok_and(|it| it.is_symlink());
                return Ok(json(&About::of(&fs::metadata(there)?, is_link)));
            }
            Question::MakeFolder { path } => fs::create_dir_all(reach.to_write(&path)?)?,
            Question::Delete { path } => doing::remove(&reach.itself(&path)?)?,
            Question::Show { path } => show(&reach.to_read(&path)?)?,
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
                let Handle {
                    path,
                    is_for_reading,
                } = files.handle(number)?;
                // Its path is no more than the handle was
                if !is_for_reading {
                    reach.choose(&path, remember)?;
                }
                return Ok(json(&written(&path)));
            }
            Question::Remembered {} => {
                let all = reach.remembered();
                let all: Vec<_> = all.iter().map(|path| written(path)).collect();
                return Ok(json(&all));
            }
            Question::Forget { path } => reach.forget(&path)?,
            // The others were answered before
            Question::List { .. }
            | Question::ThrowAway { .. }
            | Question::Move { .. }
            | Question::Copy { .. }
            | Question::Read { .. }
            | Question::ReadAll { .. }
            | Question::Watch { .. }
            | Question::Unwatch { .. } => {}
        }
        Ok(json(&()))
    }
    fn read(&self, path: &DiskPath, from: u64, length: Option<u64>) -> io::Result<Answer> {
        doing::read(self.open(path)?, from, length).map(Read::told)
    }
    /// With `since`, two that have read the same must not both write.
    fn turn_for(&self, since: Option<u64>) -> Turn<'_> {
        if since.is_some() {
            Turn::Alone(self.reach.alone())
        } else {
            Turn::Together(self.reach.together())
        }
    }
    /// Gives when it was written, for the next time.
    pub fn write(&self, how: &Writing, all: &[u8]) -> Answer {
        let _turn = self.turn_for(how.since);
        let written = self.reach.to_write(&how.path).and_then(|path| {
            Changed::unless(&path, how.since, || {
                if how.append {
                    doing::append(&path, all)
                } else {
                    write_beside(&path, all)
                }
            })
        });
        written.map_or_else(|error| failed(&error), Changed::told)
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
        if watching.all().len() >= MOST_WATCHED {
            return Err(io::Error::other(format!(
                "the page watches {MOST_WATCHED} folders already. End some first"
            )));
        }
        let turn = self.reach.together();
        let folder = self.reach.to_read(path)?;
        drop(turn);
        let number = NEXT.fetch_add(1, Ordering::Relaxed);
        let watched = watch::watch(self.reach.clone(), &folder, skip, move |news| {
            if let Ok(news) = serde_json::to_string(&news) {
                tell(format!("okeruDisk({number}, {news})"));
            }
        })?;
        watching.all().insert(number, watched);
        Ok(json(&number))
    }
}
/// Held until it is done.
#[expect(dead_code, reason = "it is there to be held")]
enum Turn<'a> {
    Alone(RwLockWriteGuard<'a, ()>),
    Together(RwLockReadGuard<'a, ()>),
}
/// What has become of a file that was to be written.
enum Changed {
    At(u64),
    /// Somebody else has written it since the page has read it.
    ByAnother,
}
impl Changed {
    fn unless(
        path: &Path,
        since: Option<u64>,
        write: impl FnOnce() -> io::Result<()>,
    ) -> io::Result<Self> {
        let before = fs::metadata(path);
        if before.as_ref().is_ok_and(fs::Metadata::is_dir) {
            return Err(ErrorKind::IsADirectory.into());
        }
        let modified = |about: &fs::Metadata| About::of(about, false).modified;
        if since.is_some_and(|since| before.as_ref().map_or(0, modified) != since) {
            return Ok(Self::ByAnother);
        }
        write()?;
        Ok(Self::At(modified(&fs::metadata(path)?)))
    }
    fn told(self) -> Answer {
        match self {
            Self::At(at) => json(&at),
            Self::ByAnother => answer(
                StatusCode::GONE,
                "text/plain",
                b"the file has been written by another app since".to_vec(),
            ),
        }
    }
}
/// All of a file, or a part of it. It does not wait for ever for what is no file.
pub fn read(path: &Path, Range { from, length }: Range) -> io::Result<Read> {
    doing::read(doing::open(path)?, from, length)
}
impl Read {
    /// A page that reads a large file asks for several parts at once, and has to know that they are all of the same file.
    pub fn told(self) -> Answer {
        let mut answer = bytes(self.bytes);
        let headers = answer.headers_mut();
        headers.insert("x-size", self.size.into());
        if let Ok(state) = self.state.parse() {
            headers.insert("x-state", state);
        }
        answer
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
        crate::host::workers::run(task);
    }
}
pub type Shared = Arc<Disk>;

#[cfg(test)]
mod tests;
