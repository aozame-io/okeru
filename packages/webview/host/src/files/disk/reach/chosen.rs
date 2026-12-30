//! The folders that the person has chosen, and that stay so.
use std::path::{Path, PathBuf};
use std::sync::{MutexGuard, PoisonError};
use std::{fs, io};

use super::Reach;
use super::paths::{plain, settled, written};
use crate::files::write_beside;
use crate::names::DiskPath;

pub(super) const REMEMBERED: &str = "chosen.json";
impl Reach {
    pub(super) fn chosen(&self) -> MutexGuard<'_, Vec<PathBuf>> {
        self.chosen.lock().unwrap_or_else(PoisonError::into_inner)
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
