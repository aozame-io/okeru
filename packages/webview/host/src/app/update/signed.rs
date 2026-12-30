//! What the maker of the app has signed: it is read and checked here, and nothing else is believed.
use std::cmp::Ordering;
use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::{error, io};

use semver::Version;
use serde::{Deserialize, Serialize};

use crate::names::{AppId, AppVersion, PublicKey, Signature, UpdateFile, UpdateFolder};

/// What the app says of its newer versions.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    pub(super) from: UpdateFolder,
    pub(super) public_key: PublicKey,
    /// The file there that tells of the newest one for this kind of computer.
    pub(super) file: UpdateFile,
}

/// That file. `signed` is the text that was signed, letter by letter.
#[derive(Deserialize)]
pub(super) struct Told {
    pub(super) signed: String,
    signature: Signature,
}

/// What is in `signed`. All of it is held against this app: a server could give out one for another app, for another computer, or an
/// old one with a mistake that everybody knows by now.
#[derive(Deserialize)]
pub(super) struct Release {
    id: AppId,
    /// The name of the file that tells of it.
    r#for: UpdateFile,
    pub(super) version: AppVersion,
    pub(super) file: UpdateFile,
    pub(super) size: u64,
    /// Of the file.
    pub(super) signature: Signature,
}

/// For the page.
#[derive(Clone, Serialize)]
pub struct Newer {
    pub(super) version: String,
    /// It was to be put in a short while ago, and yet the app is still the old one.
    pub(super) tried: bool,
}

pub(super) const MOST_TOLD: u64 = 64 * 1024;

pub(super) fn other(why: impl Into<String>) -> io::Error {
    io::Error::other(why.into())
}

fn bytes<const COUNT: usize>(hex: &str) -> io::Result<[u8; COUNT]> {
    let mut all = [0; COUNT];
    for (at, byte) in all.iter_mut().enumerate() {
        let two = hex
            .get(at * 2..at * 2 + 2)
            .ok_or(io::ErrorKind::InvalidData)?;
        *byte = u8::from_str_radix(two, 16).map_err(other_of)?;
    }
    Ok(all)
}

fn other_of(error: impl error::Error) -> io::Error {
    other(error.to_string())
}

/// Whether the maker of the app has signed exactly this.
pub(super) fn check(key: &PublicKey, signature: &Signature, mut from: impl Read) -> io::Result<()> {
    let wrong = |_| other("the newer version is not signed with the key of this app");
    let key = ed25519_compact::PublicKey::new(bytes(key.as_ref())?);
    let signature = ed25519_compact::Signature::new(bytes(signature.as_ref())?);
    let mut state = key.verify_incremental(&signature).map_err(wrong)?;
    let mut part = vec![0; 1 << 16];
    loop {
        match from.read(&mut part)? {
            0 => return state.verify().map_err(wrong),
            count => state.absorb(part.get(..count).unwrap_or_default()),
        }
    }
}

pub(super) fn is_newer(than: &str, version: &str) -> io::Result<bool> {
    let read = |text: &str| Version::parse(text).map_err(other_of);
    Ok(read(version)?.cmp_precedence(&read(than)?) == Ordering::Greater)
}

/// What the text of that file says, or why it is not for this app.
pub(super) fn release_in(text: &[u8], source: &Source, id: &AppId) -> io::Result<Release> {
    let told: Told = serde_json::from_slice(text)?;
    check(&source.public_key, &told.signature, told.signed.as_bytes())?;
    let release: Release = serde_json::from_str(&told.signed)?;
    if release.id != *id || release.r#for != source.file {
        return Err(other("the newer version is one of another app"));
    }
    Ok(release)
}

pub(super) fn check_file(path: &Path, release: &Release, source: &Source) -> io::Result<()> {
    check_opened(&File::open(path)?, release, source)
}

pub(super) fn check_opened(file: &File, release: &Release, source: &Source) -> io::Result<()> {
    if file.metadata()?.len() != release.size {
        return Err(other("the newer version has not come as a whole"));
    }
    check(&source.public_key, &release.signature, file)
}
