//! What JSON has no room for. Each may stand anywhere in what a function takes or gives.
use std::ops::Deref;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Deserializer, Serialize, Serializer};
use ts_rs::{Config, TS};

use crate::bytes::Bytes;
use crate::pack::{Came, Goes, give, take};

impl Serialize for Bytes {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        give(serializer, Goes::Bytes(self.clone()))
    }
}
impl<'de> Deserialize<'de> for Bytes {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        match take(deserializer)? {
            Came::Bytes(bytes) => Ok(bytes.into()),
            Came::Long(stream, size) => stream.whole(size).map_err(serde::de::Error::custom),
            Came::Stream(_) | Came::Path(_) => {
                Err(serde::de::Error::custom("this is to be a Uint8Array"))
            }
        }
    }
}

/// A file or a folder that the person has given to the page. The page has it as a `FileSystemHandle`, and cannot name one by itself.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct File(PathBuf);
impl File {
    /// Where it is on this computer.
    #[must_use]
    pub fn path(&self) -> &Path {
        &self.0
    }
}
impl Deref for File {
    type Target = Path;
    fn deref(&self) -> &Path {
        &self.0
    }
}
impl AsRef<Path> for File {
    fn as_ref(&self) -> &Path {
        &self.0
    }
}
impl<'de> Deserialize<'de> for File {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        match take(deserializer)? {
            Came::Path(path) => Ok(Self(path.into())),
            Came::Bytes(_) | Came::Long(..) | Came::Stream(_) => {
                Err(serde::de::Error::custom("this is to be a FileSystemHandle"))
            }
        }
    }
}
/// So that a value with a file in it can have both. The page cannot use a path, so to give one is an error.
impl Serialize for File {
    fn serialize<S: Serializer>(&self, _: S) -> Result<S::Ok, S::Error> {
        Err(serde::ser::Error::custom(
            "a file cannot be given to the page. Give its bytes or a stream",
        ))
    }
}

macro_rules! known_as {
    ($kind:ty, $name:literal) => {
        impl TS for $kind {
            type WithoutGenerics = Self;
            type OptionInnerType = Self;
            fn name(_: &Config) -> String {
                $name.to_owned()
            }
            fn inline(_: &Config) -> String {
                $name.to_owned()
            }
        }
    };
}
known_as!(Bytes, "Uint8Array<ArrayBuffer>");
known_as!(File, "FileSystemHandle");
