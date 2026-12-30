//! What replaces the app once it has ended.
use std::fs;
use std::io;
use std::path::Path;
use std::path::PathBuf;

use super::place;
use super::signed::check;
use super::signed::is_newer;
use super::signed::other;
use super::signed::release_in;
use crate::app::about::About;

#[cfg(not(windows))]
pub(super) const FINISH: &str = "--okeru-update";
#[cfg(not(windows))]
pub(super) const REOPEN: &str = "--reopen";
/// The program itself, begun by the one that ends. It replaces the app, which cannot be done while a page still reads its files.
#[cfg(not(windows))]
pub struct Finishing {
    told: PathBuf,
    reopens: bool,
}
#[cfg(not(windows))]
impl Finishing {
    pub fn asked() -> Option<Self> {
        let mut given = std::env::args_os().skip(1);
        given.next().filter(|first| first == FINISH)?;
        Some(Self {
            told: given.next()?.into(),
            reopens: given.next().is_some_and(|last| last == REOPEN),
        })
    }
    pub fn run(self, about: &About, beside: &Path) -> Result<(), Box<dyn std::error::Error>> {
        io::copy(&mut io::stdin(), &mut io::sink())?;
        let done = self.put(about, beside);
        if self.reopens {
            place::open(beside)?;
        }
        Ok(done?)
    }
    /// Anybody can begin a program with these words, so all is looked at again.
    fn put(&self, about: &About, beside: &Path) -> io::Result<()> {
        let source = about.update.as_ref().ok_or(io::ErrorKind::Unsupported)?;
        let release = release_in(&fs::read(&self.told)?, source, &about.id)?;
        if !is_newer(about.version.as_ref(), release.version.as_ref())? {
            return Err(other("this version is not a newer one"));
        }
        let path = self.told.with_file_name(release.file.as_ref());
        // What is checked is what is put in, and not the file, which could be another one a moment later
        let whole = fs::read(path)?;
        check(&source.public_key, &release.signature, whole.as_slice())?;
        place::put(&whole, about, beside)
    }
}
