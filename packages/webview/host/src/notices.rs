//! `notify()` of the page: a notification with a picture and buttons, now or at a time. A press on it opens a page of the app. The
//! `Notification` of the web is another matter (`notified.rs`).
#[cfg(target_os = "macos")]
pub mod notified;

use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::names::{NoticeId, NoticeText, Place};

#[cfg(target_os = "linux")]
#[path = "notices/linux.rs"]
mod system;
#[cfg(target_os = "macos")]
#[path = "notices/macos.rs"]
mod system;
#[cfg(windows)]
#[path = "notices/windows.rs"]
mod system;
pub use system::*;

#[derive(Clone, Deserialize)]
pub struct Notice {
    /// One with the same id takes the place of the one before.
    pub id: NoticeId,
    pub title: NoticeText,
    pub body: NoticeText,
    pub silent: bool,
    /// Without one, a press only brings the app to the front.
    pub open: Option<Place>,
    /// Beside the text.
    pub icon: Option<Picture>,
    /// The large one.
    pub image: Option<Picture>,
    pub buttons: Vec<Button>,
    /// In milliseconds since 1970. Left out, it is shown now.
    pub at: Option<u64>,
}
#[derive(Clone, Deserialize)]
pub struct Button {
    pub title: NoticeText,
    pub open: Place,
}
impl Notice {
    /// How long it is until then, or nothing when it is time.
    pub fn waits(&self) -> Option<Duration> {
        let at = UNIX_EPOCH.checked_add(Duration::from_millis(self.at?))?;
        at.duration_since(SystemTime::now()).ok()
    }
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(
    target_os = "linux",
    expect(dead_code, reason = "no desktop says that the person wants none")
)]
pub enum Shown {
    On,
    /// The person does not want any.
    Refused,
}

/// A PNG that the page has handed over before, for the systems read it from a file.
#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(transparent)]
pub struct Picture(u32);
/// As long as a notification may wait for its time or lie there unread, more or less.
const KEPT: Duration = Duration::from_hours(24 * 60);
impl Picture {
    /// `folder`: where the app stores things.
    pub fn keep(folder: &Path, bytes: &[u8]) -> std::io::Result<Self> {
        let folder = folder.join("notices");
        std::fs::create_dir_all(&folder)?;
        for file in std::fs::read_dir(&folder)?.flatten() {
            let written = file.metadata().and_then(|about| about.modified());
            let age = written.ok().and_then(|at| at.elapsed().ok());
            if age.is_some_and(|age| age > KEPT) {
                let _ = std::fs::remove_file(file.path());
            }
        }
        let mut hasher = DefaultHasher::new();
        bytes.hash(&mut hasher);
        SystemTime::now().hash(&mut hasher);
        let [a, b, c, d, ..] = hasher.finish().to_le_bytes();
        let picture = Self(u32::from_le_bytes([a, b, c, d]));
        std::fs::write(picture.within(&folder), bytes)?;
        Ok(picture)
    }
    fn within(self, folder: &Path) -> PathBuf {
        folder.join(format!("{}.png", self.0))
    }
    pub fn path(self, folder: &Path) -> PathBuf {
        self.within(&folder.join("notices"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picture_is_a_file_of_its_own() {
        let folder = std::env::temp_dir().join(format!("okeru-notices-{}", std::process::id()));
        let picture = Picture::keep(&folder, b"dots").unwrap();
        assert_eq!(std::fs::read(picture.path(&folder)).unwrap(), b"dots");
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn only_a_time_that_comes_is_waited_for() {
        let at = |at: u64| {
            let text = format!(
                r#"{{"id":"a","title":"","body":"","silent":false,"buttons":[],"at":{at}}}"#
            );
            serde_json::from_str::<Notice>(&text).unwrap().waits()
        };
        assert_eq!(at(1), None);
        assert!(at(4_000_000_000_000).is_some());
    }
}
