//! Where on the disk the page may read and write: what the maker of the app has said (`files` in `okeru.json`), what the person has
//! chosen, and a folder of the app's own. Every path of a page goes through here, and only what comes out of here is touched.
use std::fs;
use std::io::{self, ErrorKind};
use std::path::{Component, Path, PathBuf};
use std::sync::{
    Mutex, MutexGuard, OnceLock, PoisonError, RwLock, RwLockReadGuard, RwLockWriteGuard,
};

use serde::Deserialize;

use crate::files::write_beside;
use crate::names::DiskPath;

/// The folders that each system has a place for.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Place {
    /// Of this app alone. It may always use it.
    Data,
    Desktop,
    Documents,
    Downloads,
    Home,
    Music,
    Pictures,
    Temp,
    Videos,
}
/// `all`, `documents`, `documents/Notes` or the whole path of a folder.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(try_from = "DiskPath")]
pub enum Said {
    All,
    In(Place, PathBuf),
    At(PathBuf),
}
impl TryFrom<DiskPath> for Said {
    type Error = String;
    fn try_from(text: DiskPath) -> Result<Self, String> {
        let text = text.as_ref();
        if text == "all" {
            return Ok(Self::All);
        }
        let is_plain = |path: &Path| {
            let mut parts = path.components();
            parts.all(|part| matches!(part, Component::Normal(_)))
        };
        let (first, rest) = text.split_once('/').unwrap_or((text, ""));
        let place = serde_json::from_value(first.into());
        match place {
            Ok(place) if is_plain(Path::new(rest)) => Ok(Self::In(place, rest.into())),
            _ if Path::new(text).is_absolute() => Ok(Self::At(text.into())),
            _ => Err(format!("{text} is no folder that an app can have")),
        }
    }
}
/// Nothing of it: only what the person chooses.
#[derive(Clone, Debug, Default, Deserialize)]
pub struct Rules {
    #[serde(default)]
    pub read: Vec<Said>,
    /// It may be read, too.
    #[serde(default)]
    pub write: Vec<Said>,
}

#[derive(Default)]
struct Scope {
    is_all: bool,
    folders: Vec<PathBuf>,
}
impl Scope {
    fn has(&self, path: &Path) -> bool {
        self.is_all || self.folders.iter().any(|folder| path.starts_with(folder))
    }
}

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
            Place::Temp => Some(std::env::temp_dir()),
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
    fn chosen(&self) -> MutexGuard<'_, Vec<PathBuf>> {
        self.chosen.lock().unwrap_or_else(PoisonError::into_inner)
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

    /// The person has chosen it. `remember`: also for the next time that the app is opened.
    pub fn choose(&self, path: &Path, remember: bool) -> io::Result<()> {
        let path = settled(path)?;
        // Until all is written down, for another window may do the same
        let mut chosen = self.chosen();
        if !chosen.contains(&path) {
            chosen.push(path.clone());
        }
        if remember {
            let mut all = self.remembered();
            all.retain(|one| *one != path);
            all.insert(0, path);
            self.remember(&all)?;
        }
        Ok(())
    }
    /// The last one first.
    pub fn remembered(&self) -> Vec<PathBuf> {
        let all = fs::read(self.kept.join(REMEMBERED)).unwrap_or_default();
        serde_json::from_slice(&all).unwrap_or_default()
    }
    fn remember(&self, all: &[PathBuf]) -> io::Result<()> {
        // A path that is no text cannot be written down
        fs::create_dir_all(&self.kept)?;
        write_beside(&self.kept.join(REMEMBERED), &serde_json::to_vec(all)?)
    }
    pub fn forget(&self, path: &DiskPath) -> io::Result<()> {
        let path = plain(path)?;
        let real = self.found(path).unwrap_or_else(|_| path.to_owned());
        let named = written(path);
        let stays = |one: &PathBuf| *one != real && written(one) != named;
        let mut chosen = self.chosen();
        chosen.retain(stays);
        let mut all = self.remembered();
        all.retain(stays);
        self.remember(&all)
    }
}
const REMEMBERED: &str = "chosen.json";

fn refused(path: &Path, what: &str) -> io::Error {
    let path = path.display();
    io::Error::new(
        ErrorKind::PermissionDenied,
        format!(
            "the app may not {what} {path}. The person can choose it, or `files.{what}` can name its folder"
        ),
    )
}
/// A whole path, with nothing in it that has another meaning.
fn plain(path: &DiskPath) -> io::Result<&Path> {
    let path = Path::new(path.as_ref());
    let wrong = |why: &str| {
        let text = format!("{}: {why}", path.display());
        io::Error::new(ErrorKind::InvalidInput, text)
    };
    if !path.is_absolute() {
        return Err(wrong("it has to be a whole path"));
    }
    if path.components().any(|part| part == Component::ParentDir) {
        return Err(wrong("it cannot have .. in it"));
    }
    #[cfg(windows)]
    {
        use std::path::Prefix;
        let is_strange = path.components().any(|part| match part {
            Component::Prefix(prefix) => {
                matches!(prefix.kind(), Prefix::DeviceNS(_) | Prefix::Verbatim(_))
            }
            // A part of a file that nobody sees
            Component::Normal(name) => {
                let name = name.to_string_lossy();
                // Or several at once, or another name than it seems: Windows leaves out what is at the end
                name.contains([':', '*', '?', '"', '<', '>', '|']) || name.ends_with(['.', ' '])
            }
            Component::RootDir | Component::CurDir | Component::ParentDir => false,
        });
        if is_strange {
            return Err(wrong("it is no file or folder"));
        }
    }
    Ok(path)
}
/// The computer that a path of Windows is on, when it is another one.
#[cfg(windows)]
fn server_of(path: &Path) -> Option<String> {
    use std::path::Prefix;
    match path.components().next() {
        Some(Component::Prefix(prefix)) => match prefix.kind() {
            Prefix::UNC(server, _) | Prefix::VerbatimUNC(server, _) => {
                Some(server.to_string_lossy().to_lowercase())
            }
            // A disk without a letter
            Prefix::Verbatim(name) if name.to_string_lossy().starts_with("Volume{") => None,
            // There are more ways to say it, and nobody needs them
            Prefix::DeviceNS(name) | Prefix::Verbatim(name) => {
                Some(format!(r"\{}", name.to_string_lossy()))
            }
            Prefix::VerbatimDisk(_) | Prefix::Disk(_) => None,
        },
        Some(
            Component::RootDir | Component::CurDir | Component::ParentDir | Component::Normal(_),
        )
        | None => None,
    }
}
#[cfg(not(windows))]
fn server_of(_: &Path) -> Option<String> {
    None
}
/// Where it really is, without links. What is not there yet has the place that it would get.
pub fn settled(path: &Path) -> io::Result<PathBuf> {
    match fs::canonicalize(path) {
        Err(error) if error.kind() == ErrorKind::NotFound => {
            // A link to nothing: what is written there would come to be somewhere else
            if fs::symlink_metadata(path).is_ok() {
                return Err(error);
            }
            match (path.parent(), path.file_name()) {
                (Some(folder), Some(name)) => Ok(settled(folder)?.join(name)),
                _ => Err(error),
            }
        }
        found => found,
    }
}

/// Whether the folder that it is in is still where it was, and no link has come into the way.
pub fn is_still(path: &Path) -> bool {
    settled(path).is_ok_and(|now| now == path)
}
/// More links than that lead round and round.
const MOST_LINKS: usize = 40;
/// The same place, by where the first link on the way leads. Nothing behind the link is touched.
fn through(path: &Path) -> Option<PathBuf> {
    let mut at = PathBuf::new();
    let mut parts = path.components();
    while let Some(part) = parts.next() {
        at.push(part);
        if !matches!(part, Component::Normal(_)) || !fs::symlink_metadata(&at).ok()?.is_symlink() {
            continue;
        }
        let leads = fs::read_link(&at).ok()?;
        at.pop();
        let mut leads = leads.as_path();
        while let Ok(rest) = leads.strip_prefix("..") {
            at.pop();
            leads = rest;
        }
        at.push(leads);
        at.push(parts.as_path());
        return Some(at);
    }
    None
}
/// Whether a link on the way does, without going there.
pub fn leads_to_another_computer(path: &Path) -> bool {
    let own = server_of(path);
    cfg!(windows)
        && std::iter::successors(through(path), |one| {
            // No further, once it is there
            (server_of(one) == own).then(|| through(one)).flatten()
        })
        .take(MOST_LINKS)
        .any(|one| server_of(&one) != own)
}
/// The path, and all others that its links make of it.
fn ways(path: &Path) -> Vec<PathBuf> {
    let next = |path: &PathBuf| through(path);
    let all = std::iter::successors(Some(path.to_owned()), next);
    let mut all: Vec<_> = all.take(MOST_LINKS).collect();
    all.extend(settled(path));
    all
}
fn lower(path: &Path) -> String {
    path.to_string_lossy().to_lowercase()
}
/// What tells a file or a folder from all others, whatever it is called.
#[cfg(unix)]
#[derive(PartialEq, Eq)]
pub struct Id(u64, u64);
#[cfg(unix)]
impl Id {
    pub fn of(path: &Path) -> Option<Self> {
        use std::os::unix::fs::MetadataExt;
        let about = fs::symlink_metadata(path).ok()?;
        Some(Self(about.dev(), about.ino()))
    }
    pub fn of_file(file: &fs::File) -> Option<Self> {
        use std::os::unix::fs::MetadataExt;
        let about = file.metadata().ok()?;
        Some(Self(about.dev(), about.ino()))
    }
}
#[cfg(windows)]
#[derive(PartialEq, Eq)]
pub struct Id(same_file::Handle);
#[cfg(windows)]
impl Id {
    pub fn of(path: &Path) -> Option<Self> {
        let about = fs::symlink_metadata(path).ok()?;
        // It would be of what the link leads to
        let handle = || same_file::Handle::from_path(path).ok();
        (!about.is_symlink()).then(handle)?.map(Self)
    }
    pub fn of_file(file: &fs::File) -> Option<Self> {
        let file = file.try_clone().ok()?;
        same_file::Handle::from_file(file).ok().map(Self)
    }
}

/// As people write it: Windows puts `\\?\` before the real place of a file.
pub fn written(path: &Path) -> String {
    let text = path.to_string_lossy();
    if cfg!(windows) {
        if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
            return format!(r"\\{rest}");
        }
        if let Some(rest) = text.strip_prefix(r"\\?\") {
            return rest.to_owned();
        }
    }
    text.into_owned()
}
