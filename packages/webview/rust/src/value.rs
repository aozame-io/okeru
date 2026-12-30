//! What JSON has no room for. Each may stand anywhere in what a function takes or gives.
use crate::pack::{Came, Goes, give, take};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::fmt;
use std::ops::Deref;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use ts_rs::{Config, TS};

/// Bytes as they are, which the page has as a `Uint8Array`. A `Vec<u8>` would be a list of numbers there, and slow.
#[derive(Clone, Default, Eq, Hash, PartialEq)]
pub struct Bytes(Arc<Vec<u8>>);
impl Bytes {
    #[must_use]
    pub fn into_vec(self) -> Vec<u8> {
        Arc::unwrap_or_clone(self.0)
    }
}
impl Deref for Bytes {
    type Target = [u8];
    fn deref(&self) -> &[u8] {
        &self.0
    }
}
impl AsRef<[u8]> for Bytes {
    fn as_ref(&self) -> &[u8] {
        self
    }
}
impl From<Vec<u8>> for Bytes {
    fn from(bytes: Vec<u8>) -> Self {
        Self(Arc::new(bytes))
    }
}
impl From<&[u8]> for Bytes {
    fn from(bytes: &[u8]) -> Self {
        bytes.to_vec().into()
    }
}
impl From<Bytes> for Vec<u8> {
    fn from(bytes: Bytes) -> Self {
        bytes.into_vec()
    }
}
impl fmt::Debug for Bytes {
    fn fmt(&self, into: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(into, "Bytes({})", self.len())
    }
}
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
            _ => Err(serde::de::Error::custom("this is to be a Uint8Array")),
        }
    }
}

/// A file or a folder that the person has given to the page. The page has it as a `FileSystemHandle`, and cannot name one by itself.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct File(PathBuf);
impl File {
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
            _ => Err(serde::de::Error::custom("this is to be a FileSystemHandle")),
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
