//! Where on the disk the page may read and write: what the maker of the app has said (`files` in `okeru.json`), what the person has
//! chosen, and a folder of the app's own. Every path of a page goes through here, and only what comes out of here is touched.
mod chosen;
mod paths;
mod said;

use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, PoisonError, RwLock, RwLockReadGuard, RwLockWriteGuard};
use std::{env, fs, io};

use chosen::REMEMBERED;
pub use paths::{Id, is_still, leads_to_another_computer, settled, written};
use paths::{MOST_LINKS, lower, plain, refused, server_of, through, ways};
use said::Scope;
pub use said::{Place, Rules, Said};

use crate::names::DiskPath;

pub struct Reach {
    rules: Rules,
    /// Where the app stores things.
    kept: PathBuf,
    /// Never written: the app itself, and what it stores. Else a page could give itself more than it was given.
    closed: Vec<PathBuf>,
    /// By every name that leads there. A link on the way must not be taken away either, for the page could put its own folder there.
    closed_ways: Vec<PathBuf>,
    /// A link that comes to a place after it was looked at, and before it is used, would lead the page out. So whatever may put a link
    /// somewhere has this alone, and all else has it together with others from the look until the use.
    turn: RwLock<()>,
    /// Looked up only once, and not before the app uses a file: a Mac may ask the person then. A folder that is put in the place of one of
    /// them later is not one of them.
    scopes: OnceLock<(Scope, Scope)>,
    /// The folders of the scopes, by every name. They stay: the next time, a link in the place of one would be taken for it.
    roots: OnceLock<Vec<PathBuf>>,
    /// What the person has chosen, in every window of the app.
    chosen: Mutex<Vec<PathBuf>>,
}

/// The app that this window belongs to: the folder of the program, or all of the `.app` of a Mac.
fn app_with(beside: &Path) -> PathBuf {
    let app = beside.ancestors().nth(2).filter(|app| {
        cfg!(target_os = "macos") && app.extension().is_some_and(|ending| ending == "app")
    });
    app.unwrap_or(beside).to_owned()
}

fn as_it_is(path: PathBuf) -> PathBuf {
    settled(&path).unwrap_or(path)
}

impl Reach {
    /// `beside`: what belongs to the program. `kept`: where the app stores things.
    pub fn new(rules: Rules, beside: &Path, kept: &Path) -> Self {
        let remembered = fs::read(kept.join(REMEMBERED)).unwrap_or_default();
        let remembered: Vec<PathBuf> = serde_json::from_slice(&remembered).unwrap_or_default();
        let closed = [app_with(beside), kept.to_owned()];
        Self {
            rules,
            kept: as_it_is(kept.to_owned()),
            closed_ways: closed.iter().flat_map(|one| ways(one)).collect(),
            closed: closed.map(as_it_is).into(),
            turn: RwLock::default(),
            scopes: OnceLock::new(),
            roots: OnceLock::new(),
            chosen: Mutex::new(remembered),
        }
    }

    pub fn place(&self, place: Place) -> Option<PathBuf> {
        match place {
            Place::Data => {
                let own = self.kept.join("files");
                fs::create_dir_all(&own).ok()?;
                // A link in its place would open what it leads to
                is_still(&own).then_some(own)
            }
            Place::Desktop => dirs::desktop_dir(),
            Place::Documents => dirs::document_dir(),
            Place::Downloads => dirs::download_dir(),
            Place::Home => dirs::home_dir(),
            Place::Music => dirs::audio_dir(),
            Place::Pictures => dirs::picture_dir(),
            Place::Temp => Some(env::temp_dir()),
            Place::Videos => dirs::video_dir(),
        }
    }

    fn folders<'a>(&'a self, said: &'a [Said]) -> impl Iterator<Item = PathBuf> + 'a {
        said.iter().filter_map(|one| match one {
            Said::All => None,
            Said::In(place, rest) if rest.as_os_str().is_empty() => self.place(*place),
            Said::In(place, rest) => self.place(*place).map(|place| place.join(rest)),
            Said::At(path) => Some(path.clone()),
        })
    }

    fn scope(&self, said: &[Said]) -> Scope {
        Scope {
            is_all: said.contains(&Said::All),
            folders: self.folders(said).map(as_it_is).collect(),
        }
    }

    fn roots(&self) -> &[PathBuf] {
        self.roots.get_or_init(|| {
            let all = self.folders(&self.rules.read);
            let all = all.chain(self.folders(&self.rules.write));
            let own = self.kept.join("files");
            all.chain([own]).flat_map(|one| ways(&one)).collect()
        })
    }

    /// From the look at a path until it has been used.
    pub fn together(&self) -> RwLockReadGuard<'_, ()> {
        self.turn.read().unwrap_or_else(PoisonError::into_inner)
    }

    /// For what may put a link somewhere.
    pub fn alone(&self) -> RwLockWriteGuard<'_, ()> {
        self.turn.write().unwrap_or_else(PoisonError::into_inner)
    }

    /// To read, and to write.
    fn scopes(&self) -> &(Scope, Scope) {
        self.scopes.get_or_init(|| {
            let mut write = self.rules.write.clone();
            write.push(Said::In(Place::Data, PathBuf::new()));
            (self.scope(&self.rules.read), self.scope(&write))
        })
    }

    fn may_read(&self, path: &Path) -> bool {
        self.scopes().0.has(path) || self.has_to_write(path)
    }

    fn has_to_write(&self, path: &Path) -> bool {
        self.scopes().1.has(path) || self.chosen().iter().any(|one| path.starts_with(one))
    }

    fn is_open(&self, path: &Path) -> bool {
        let own = self.kept.join("files");
        if path.starts_with(&own) {
            return true;
        }
        if self.closed.iter().any(|closed| path.starts_with(closed)) {
            return false;
        }
        // A disk may be there a second time, by another name
        let closed: Vec<_> = self.closed.iter().filter_map(|one| Id::of(one)).collect();
        let own = Id::of(&own);
        let mut ups = path.ancestors().filter_map(Id::of);
        ups.find_map(|up| {
            if own.as_ref() == Some(&up) {
                return Some(true);
            }
            closed.contains(&up).then_some(false)
        })
        .unwrap_or(true)
    }

    fn may_write(&self, path: &Path) -> bool {
        self.is_open(path) && self.has_to_write(path)
    }

    /// The real place of a path that the page has written, if it may be looked at. The path itself is not touched before it is known that
    /// it is on this computer: Windows would log in to another one, for whoever has that to see.
    fn found(&self, path: &Path) -> io::Result<PathBuf> {
        if cfg!(windows) {
            // Nor where a link on the way leads
            let mut at = Some(path.to_owned());
            let mut left = MOST_LINKS;
            while let Some(one) = at {
                if left == 0 || !self.is_known(&one) {
                    return Err(refused(path, "read"));
                }
                left -= 1;
                at = through(&one);
            }
        }
        settled(path)
    }

    /// Whether it is on this computer, or on one that has something that the page may use.
    fn is_known(&self, path: &Path) -> bool {
        let Some(server) = server_of(path) else {
            return true;
        };
        let (read, write) = self.scopes();
        let known = |one: &PathBuf| server_of(one).as_ref() == Some(&server);
        read.is_all
            || write.is_all
            || read.folders.iter().chain(&write.folders).any(known)
            || self.chosen().iter().any(known)
    }

    pub fn to_read(&self, path: &DiskPath) -> io::Result<PathBuf> {
        let path = plain(path)?;
        match self.found(path) {
            Ok(real) if self.may_read(&real) => Ok(real),
            Ok(_) => Err(refused(path, "read")),
            Err(error) if error.kind() == ErrorKind::PermissionDenied => Err(refused(path, "read")),
            Err(error) => Err(self.told(path, error)),
        }
    }

    /// What went wrong, unless the page may not know what is there.
    fn told(&self, path: &Path, error: io::Error) -> io::Error {
        if server_of(path).is_some() {
            return refused(path, "read");
        }
        // A disk that is not there any more has no folder to look at, but the person has chosen this
        let named = written(path);
        let mut chosen = self.remembered().into_iter();
        if chosen.any(|one| Path::new(&named).starts_with(written(&one))) {
            return error;
        }
        let mut up = path.ancestors().skip(1);
        match up.find_map(|up| fs::canonicalize(up).ok()) {
            Some(there) if self.may_read(&there) => error,
            _ => refused(path, "read"),
        }
    }

    /// To write what is there, or something new.
    pub fn to_write(&self, path: &DiskPath) -> io::Result<PathBuf> {
        let real = self.to_read(path)?;
        if self.may_write(&real) {
            Ok(real)
        } else {
            Err(refused(Path::new(path.as_ref()), "write"))
        }
    }

    /// To take away or to put something new there. A link is meant itself, and not what it leads to.
    pub fn itself(&self, path: &DiskPath) -> io::Result<PathBuf> {
        let given = plain(path)?;
        let no = || refused(given, "write");
        let (Some(folder), Some(name)) = (given.parent(), given.file_name()) else {
            return Err(no());
        };
        let folder = self.found(folder).map_err(|error| {
            if error.kind() == ErrorKind::PermissionDenied {
                no()
            } else {
                self.told(given, error)
            }
        })?;
        let path = folder.join(name);
        // It may have a second name, such as a short one on Windows, or one in other letters
        let path = match fs::symlink_metadata(&path) {
            Ok(about) if !about.is_symlink() => fs::canonicalize(&path)?,
            _ => path,
        };
        if self.may_write(&path) && self.may_go(&path) {
            Ok(path)
        } else {
            Err(no())
        }
    }

    /// Whether nothing goes with it that is to stay where it is, such as with the folder of the person.
    fn may_go(&self, path: &Path) -> bool {
        let id = Id::of(path);
        // Some disks take `A` and `a` for one
        let named = lower(path);
        let is_it = |up: &Path| lower(up) == named || (id.is_some() && Id::of(up) == id);
        let mut stay = self.closed.iter().chain(&self.closed_ways);
        path.parent().is_some()
            && !stay.any(|one| one.ancestors().any(is_it))
            && !self.roots().iter().any(|one| one.ancestors().any(is_it))
    }

    /// For a file or a folder that the page has as a handle.
    pub fn may_change(&self, path: &Path, is_going: bool) -> bool {
        let path = as_it_is(path.to_owned());
        self.is_open(&path) && (!is_going || self.may_go(&path))
    }
}
