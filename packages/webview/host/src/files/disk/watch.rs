//! Tells the page what changes in a folder and in all folders in it.
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, channel};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use std::{fs, io, thread};

use notify::event::{EventKind, ModifyKind};
use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher as _};
use serde::Serialize;

use super::reach::{Reach, is_still};
use crate::app::locked::locked;
use crate::files::BESIDE;
use crate::names::EntryName;

/// Changes that come within this time of one another are told together.
const QUIET: Duration = Duration::from_millis(80);
/// So long at most, when they do not end.
const LATEST: Duration = Duration::from_millis(500);
/// With more than this, the page is better off reading the folder again.
const MOST: usize = 5000;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Change {
    Made,
    Changed,
    Gone,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct News {
    /// The ways from the folder.
    changes: Vec<(String, Change)>,
    /// There was too much of it, or the system has lost some: the folder is to be read again.
    is_lost: bool,
}

/// It ends when this is dropped.
pub struct Watched {
    _watcher: Arc<Mutex<RecommendedWatcher>>,
}

/// Of one window. It ends with it.
#[derive(Default)]
pub struct Watching(Mutex<HashMap<usize, Watched>>);

impl Watching {
    pub(super) fn all(&self) -> MutexGuard<'_, HashMap<usize, Watched>> {
        locked(&self.0)
    }
}

/// The way in the folder, unless it goes through what is to be skipped.
fn way<'a>(path: &'a Path, folder: &Path, skip: &[EntryName]) -> Option<&'a Path> {
    let way = path.strip_prefix(folder).ok()?;
    let is_skipped = way
        .iter()
        .any(|part| skip.iter().any(|skip| part == skip.as_ref()));
    // Of the window itself, which writes beside a file and then takes its place
    let name = way.file_name().unwrap_or_default().to_string_lossy();
    let is_own = name.ends_with(".part") && name.starts_with(BESIDE);
    (!is_skipped && !is_own).then_some(way)
}

/// All folders in it that are to be watched, for Linux watches only one at a time.
fn folders(folder: &Path, skip: &[EntryName]) -> Vec<PathBuf> {
    let mut all = vec![folder.to_owned()];
    let mut at = 0;
    while let Some(folder) = all.get(at) {
        let inside = fs::read_dir(folder).into_iter().flatten().flatten();
        let inside: Vec<_> = inside
            .filter(|one| one.file_type().is_ok_and(|kind| kind.is_dir()))
            .filter(|one| !skip.iter().any(|skip| one.file_name() == *skip.as_ref()))
            .map(|one| one.path())
            .collect();
        all.extend(inside);
        at += 1;
    }
    all
}

#[expect(
    clippy::wildcard_enum_match_arm,
    reason = "the others say themselves what is wrong"
)]
fn wrong(error: notify::Error) -> io::Error {
    match error.kind {
        notify::ErrorKind::Io(error) => error,
        notify::ErrorKind::MaxFilesWatch => io::Error::other(
            "the system watches no more folders than it does already. Skip some, such as node_modules",
        ),
        _ => io::Error::other(error.to_string()),
    }
}

/// `tell` gets what has changed.
pub fn watch(
    reach: Arc<Reach>,
    folder: &Path,
    skip: Vec<EntryName>,
    tell: impl Fn(News) + Send + 'static,
) -> io::Result<Watched> {
    if !fs::metadata(folder)?.is_dir() {
        return Err(io::ErrorKind::NotADirectory.into());
    }
    let (give, take) = channel();
    let config = Config::default().with_follow_symlinks(false);
    let watcher = RecommendedWatcher::new(give, config).map_err(wrong)?;
    let watcher = Arc::new(Mutex::new(watcher));
    let add = {
        // Else they would hold each other, and it would never end
        let watcher = Arc::downgrade(&watcher);
        move |folder: &Path, skip: &[EntryName]| -> notify::Result<()> {
            let Some(watcher) = watcher.upgrade() else {
                return Ok(());
            };
            let _turn = reach.together();
            if !is_still(folder) {
                return Ok(());
            }
            let mut watcher = locked(&watcher);
            if !cfg!(target_os = "linux") {
                return watcher.watch(folder, RecursiveMode::Recursive);
            }
            let all = folders(folder, skip);
            // One that is gone again by now is not missed
            let mut failed = all
                .iter()
                .filter_map(|one| watcher.watch(one, RecursiveMode::NonRecursive).err());
            let full = failed.find(|error| matches!(error.kind, notify::ErrorKind::MaxFilesWatch));
            full.map_or(Ok(()), Err)
        }
    };
    add(folder, &skip).map_err(wrong)?;
    let folder = folder.to_owned();
    thread::spawn(move || {
        while let Some((touched, mut is_lost)) = gathered(&take, &folder, &skip) {
            // What it is now says more than how it came to be so, which each system tells in its own way
            let mut changes = vec![];
            if is_lost && cfg!(target_os = "linux") {
                // There may be folders among it that nobody watches yet
                let _ = add(&folder, &skip);
            }
            for (path, is_new) in touched {
                let about = fs::symlink_metadata(&path);
                let is_folder = about.as_ref().is_ok_and(fs::Metadata::is_dir);
                if cfg!(target_os = "linux") && is_new && is_folder {
                    is_lost |= add(&path, &skip).is_err();
                }
                // Only what is in it has changed, which is told by itself
                if is_folder && !is_new {
                    continue;
                }
                let change = match (about, is_new) {
                    (Err(_), _) => Change::Gone,
                    (Ok(_), true) => Change::Made,
                    (Ok(_), false) => Change::Changed,
                };
                let way = path.strip_prefix(&folder).unwrap_or(&path);
                changes.push((way.to_string_lossy().into_owned(), change));
            }
            if is_lost {
                changes.clear();
            }
            if is_lost || !changes.is_empty() {
                tell(News { changes, is_lost });
            }
        }
    });
    Ok(Watched { _watcher: watcher })
}

type Touched = BTreeMap<PathBuf, bool>;

/// What has been touched until it is quiet again, and whether each may be new. Nothing once nobody watches any more.
fn gathered(
    take: &Receiver<notify::Result<Event>>,
    folder: &Path,
    skip: &[EntryName],
) -> Option<(Touched, bool)> {
    let mut touched = Touched::new();
    let mut is_lost = false;
    let mut next = take.recv().ok();
    let end = Instant::now() + LATEST;
    next.as_ref()?;
    while let Some(event) = next {
        match event {
            Ok(event) if event.need_rescan() => is_lost = true,
            Ok(event) if !matches!(event.kind, EventKind::Access(_)) => {
                let is_new = matches!(
                    event.kind,
                    EventKind::Any
                        | EventKind::Create(_)
                        | EventKind::Remove(_)
                        | EventKind::Modify(ModifyKind::Name(_))
                );
                for path in event.paths {
                    if way(&path, folder, skip).is_some() {
                        *touched.entry(path).or_default() |= is_new;
                    }
                }
            }
            Ok(_) => {}
            // Such as a folder that was gone before it could be watched
            Err(error) => is_lost |= matches!(error.kind, notify::ErrorKind::MaxFilesWatch),
        }
        if touched.len() > MOST {
            is_lost = true;
            touched.clear();
        }
        let left = end.saturating_duration_since(Instant::now());
        next = take.recv_timeout(QUIET.min(left)).ok();
    }
    Some((touched, is_lost))
}
