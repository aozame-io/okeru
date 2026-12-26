//! The files that a page may touch: those that the person chose for it or opened it with, and no others. The page knows them by
//! a number and a name, never by where they are.
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

/// Of one window.
#[derive(Default)]
pub struct Files {
    given: Mutex<Vec<PathBuf>>,
}

/// When the file was last written, in milliseconds as a page counts them.
fn written_at(path: &Path) -> io::Result<u64> {
    let since = fs::metadata(path)?.modified()?.duration_since(UNIX_EPOCH);
    let millis = since.map_or(0, |time| time.as_millis());
    Ok(u64::try_from(millis).unwrap_or(u64::MAX))
}

impl Files {
    /// Lets the page touch the file from now on. The same file has the same number.
    pub fn give(&self, path: &Path) -> usize {
        // One that is not there yet has no other name than this
        let path = path.canonicalize().unwrap_or_else(|_| path.to_owned());
        let mut given = self
            .given
            .lock()
            .expect("no thread stops while it has the list");
        given
            .iter()
            .position(|one| *one == path)
            .unwrap_or_else(|| {
                given.push(path);
                given.len() - 1
            })
    }
    fn path(&self, number: usize) -> io::Result<PathBuf> {
        let given = self
            .given
            .lock()
            .expect("no thread stops while it has the list");
        let path = given.get(number).cloned();
        path.ok_or_else(|| io::Error::new(io::ErrorKind::PermissionDenied, "not given to the page"))
    }
    /// What is in the file, and when it was written.
    pub fn read(&self, number: usize) -> io::Result<(Vec<u8>, u64)> {
        let path = self.path(number)?;
        // In this order: when it is written between the two, the page sees a file that has changed since
        let at = written_at(&path)?;
        Ok((fs::read(&path)?, at))
    }
    pub fn write(&self, number: usize, bytes: &[u8]) -> io::Result<()> {
        write_beside(&self.path(number)?, bytes)
    }
}
/// Writes beside the file and takes its place, so that a half-written file is never left.
pub fn write_beside(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut name = path.file_name().unwrap_or_default().to_owned();
    name.push(format!(".{}.part", std::process::id()));
    let beside = path.with_file_name(name);
    let done = (|| {
        let mut file = fs::File::create(&beside)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        if let Ok(before) = fs::metadata(path) {
            fs::set_permissions(&beside, before.permissions())?;
        }
        fs::rename(&beside, path)
    })();
    if done.is_err() {
        // The file itself is as it was. What is left beside it is of no use
        let _ = fs::remove_file(&beside);
    }
    done
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let folder =
            std::env::temp_dir().join(format!("okeru-webview-{name}-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        folder
    }

    #[test]
    fn a_file_is_read_and_written_in_its_place() {
        let folder = folder("write");
        let path = folder.join("a.txt");
        fs::write(&path, "one").unwrap();
        let files = Files::default();
        let number = files.give(&path);
        assert_eq!(
            files.give(
                &folder
                    .join("../")
                    .join(folder.file_name().unwrap())
                    .join("a.txt")
            ),
            number
        );
        assert_eq!(files.read(number).unwrap().0, b"one");
        files.write(number, b"two").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"two");
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn what_was_not_given_is_not_touched() {
        let files = Files::default();
        let error = files.read(0).unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::PermissionDenied);
        assert!(files.write(3, b"").is_err());
    }
}
