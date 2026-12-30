//! What the maker of the app has said that it may reach.
use std::path::{Component, Path, PathBuf};

use serde::Deserialize;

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
#[derive(Clone, Debug, Deserialize, Eq, PartialEq)]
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
pub(super) struct Scope {
    pub(super) is_all: bool,
    pub(super) folders: Vec<PathBuf>,
}

impl Scope {
    pub(super) fn has(&self, path: &Path) -> bool {
        self.is_all || self.folders.iter().any(|folder| path.starts_with(folder))
    }
}
