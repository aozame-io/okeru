//! To write a file so that there is always a whole one.
use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::{fs, io, process};

/// How what is only there for a moment begins.
pub const BESIDE: &str = ".okeru-";

/// A new name in the same folder. Nobody can know it before, and two that write the same file do not meet.
pub fn beside(path: &Path) -> PathBuf {
    use std::hash::{BuildHasher as _, RandomState};
    let word = RandomState::new().hash_one(process::id());
    path.with_file_name(format!("{BESIDE}{word:016x}.part"))
}

/// Writes beside the file and takes its place, so that a half-written file is never left.
pub fn write_beside(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let beside = beside(path);
    let done = (|| {
        // Never through a link that somebody has put there
        let mut file = fs::File::create_new(&beside)?;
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
