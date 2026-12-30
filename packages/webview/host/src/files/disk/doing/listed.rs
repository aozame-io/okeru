//! What there is in a folder.
use std::fs::Metadata;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use std::{fs, io};

use serde::Serialize;

use crate::names::EntryName;

/// A list that is longer would only fill the memory: somebody has asked for the whole disk.
const LONGEST: usize = 1_000_000;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    File,
    Folder,
    /// A device, or a link that leads to nothing or to where the page may not go.
    Other,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct About {
    kind: Kind,
    size: u64,
    /// In milliseconds, as a page counts them.
    pub modified: u64,
    is_link: bool,
}

impl About {
    /// Of something that the page may read. A link has already been followed.
    pub fn of(about: &Metadata, is_link: bool) -> Self {
        let kind = if about.is_dir() {
            Kind::Folder
        } else if about.is_file() {
            Kind::File
        } else {
            Kind::Other
        };
        let written = about.modified().ok();
        let since = written.and_then(|time| time.duration_since(UNIX_EPOCH).ok());
        let millis = since.map_or(0, |time| time.as_millis());
        Self {
            kind,
            size: if kind == Kind::File { about.len() } else { 0 },
            modified: u64::try_from(millis).unwrap_or(u64::MAX),
            is_link,
        }
    }
}

/// The way from the folder that was asked for, and what is there. The last is `true` for a folder that could not be read.
#[derive(Debug, Serialize)]
pub struct Row(String, Kind, u64, u64, bool, bool);

/// What is in a folder, and when `deep` in all folders in it. What has a name in `skip` is left out, with all that is in it. `follow` gives
/// what a link leads to, if the page may see that. A folder behind a link is not gone into: it might lead back. `open`: `fs::read_dir`,
/// once it is sure that the folder is still the same.
pub fn list(
    folder: &Path,
    deep: bool,
    skip: &[EntryName],
    open: impl Fn(&Path) -> io::Result<fs::ReadDir>,
    follow: impl Fn(&Path) -> Option<Metadata>,
) -> io::Result<Vec<Row>> {
    let mut rows: Vec<Row> = vec![];
    // The number of its own row, and none for the first
    let mut left: Vec<(PathBuf, Option<usize>)> = vec![(folder.to_owned(), None)];
    while let Some((at, own)) = left.pop() {
        let inside = match (open(&at), own) {
            (Ok(inside), _) => inside,
            (Err(error), None) => return Err(error),
            (Err(_), Some(own)) => {
                if let Some(row) = rows.get_mut(own) {
                    row.5 = true;
                }
                continue;
            }
        };
        for one in inside {
            // It was taken away just now
            let Ok(one) = one else { continue };
            let name = one.file_name();
            if skip.iter().any(|skip| name == *skip.as_ref()) {
                continue;
            }
            let (path, Ok(itself)) = (one.path(), one.metadata()) else {
                continue;
            };
            let is_link = itself.is_symlink();
            let about = if is_link { follow(&path) } else { Some(itself) };
            let about = about.map_or(
                About {
                    kind: Kind::Other,
                    size: 0,
                    modified: 0,
                    is_link,
                },
                |about| About::of(&about, is_link),
            );
            if rows.len() == LONGEST {
                return Err(io::Error::other(format!(
                    "there are more than {LONGEST} files. Ask for less at once"
                )));
            }
            let way = path.strip_prefix(folder).unwrap_or(&path);
            let way = way.to_string_lossy().into_owned();
            let is_folder = about.kind == Kind::Folder && !is_link;
            rows.push(Row(
                way,
                about.kind,
                about.size,
                about.modified,
                is_link,
                false,
            ));
            if deep && is_folder {
                left.push((path, Some(rows.len() - 1)));
            }
        }
    }
    Ok(rows)
}
