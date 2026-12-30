//! What a page asks, and what it is told.
use std::io::ErrorKind;
use std::path::Path;
use std::sync::{RwLockReadGuard, RwLockWriteGuard};
use std::{fs, io};

use serde::Deserialize;
use wry::http::StatusCode;

use super::doing::About;
use super::reach::Place;
use crate::files::FileNumber;
use crate::host::answer::{Answer, answer, json};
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
    pub(super) path: DiskPath,
    pub(super) append: bool,
    /// When it was written as the page has read it. If it has been written since, it stays as it is.
    pub(super) since: Option<u64>,
}

/// Held until it is done.
#[expect(dead_code, reason = "it is there to be held")]
pub(super) enum Turn<'a> {
    Alone(RwLockWriteGuard<'a, ()>),
    Together(RwLockReadGuard<'a, ()>),
}

/// What has become of a file that was to be written.
pub(super) enum Changed {
    At(u64),
    /// Somebody else has written it since the page has read it.
    ByAnother,
}

impl Changed {
    pub(super) fn unless(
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

    pub(super) fn told(self) -> Answer {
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
