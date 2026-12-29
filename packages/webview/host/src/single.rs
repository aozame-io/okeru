//! On Linux, an app that is opened again opens another window of the one that runs: two programs cannot use what the web view
//! stores at the same time. A Mac does this itself, and the web view of Windows shares what it stores.
use crate::launch::Launch;
use crate::names::AppId;
use std::fs;
use std::io::{self, Read, Write};
use std::net::Shutdown;
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::time::Duration;

const DONE: &[u8] = b"done";

/// Only this person can reach it. `folder`: where the app stores things, for a system without a folder for this.
pub fn place(id: &AppId, folder: &Path) -> PathBuf {
    let own = std::env::var_os("XDG_RUNTIME_DIR").map(PathBuf::from);
    own.filter(|own| own.is_dir()).map_or_else(
        || folder.join("open.sock"),
        |own| own.join(format!("{}.sock", id.as_str())),
    )
}
/// Whether the one that runs has taken it.
pub fn hand_over(place: &Path, launch: &Launch) -> bool {
    let hand = || -> io::Result<bool> {
        let mut to = UnixStream::connect(place)?;
        to.set_read_timeout(Some(Duration::from_secs(5)))?;
        to.write_all(&serde_json::to_vec(launch)?)?;
        to.shutdown(Shutdown::Write)?;
        let mut said = vec![];
        to.read_to_end(&mut said)?;
        Ok(said == DONE)
    };
    hand().unwrap_or(false)
}
/// `open` says whether it could be told. Without a place to listen at, the app still opens.
pub fn listen(place: &Path, open: impl Fn(Launch) -> bool + Send + 'static) {
    // Nobody answered there: it is left from one that was stopped
    let _ = fs::remove_file(place);
    if let Some(folder) = place.parent() {
        let _ = fs::create_dir_all(folder);
    }
    let Ok(listener) = UnixListener::bind(place) else {
        return;
    };
    std::thread::spawn(move || {
        for mut from in listener.incoming().flatten() {
            let mut read = || -> io::Result<()> {
                from.set_read_timeout(Some(Duration::from_secs(5)))?;
                let mut text = vec![];
                (&from).take(1 << 20).read_to_end(&mut text)?;
                if open(serde_json::from_slice(&text)?) {
                    from.write_all(DONE)?;
                }
                Ok(())
            };
            // Whoever asked opens the app itself then
            let _ = read();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    #[test]
    fn the_one_that_runs_is_given_the_files() {
        let place = std::env::temp_dir().join(format!("okeru-webview-{}.sock", std::process::id()));
        let paths = Launch {
            open: Some(String::from("/new")),
            menu: Some(1),
            files: vec![PathBuf::from("/a/メモ.txt")],
        };
        assert!(!hand_over(&place, &paths));
        fs::write(&place, "left").unwrap();
        assert!(!hand_over(&place, &paths));
        let (tell, told) = mpsc::channel();
        listen(&place, move |paths| tell.send(paths).is_ok());
        assert!(hand_over(&place, &paths));
        assert_eq!(told.recv().unwrap(), paths);
        assert!(hand_over(&place, &Launch::default()));
        assert_eq!(told.recv().unwrap(), Launch::default());
        // What nobody could write by accident does not stop it
        let mut other = UnixStream::connect(&place).unwrap();
        other.write_all(b"nonsense").unwrap();
        drop(other);
        assert!(hand_over(&place, &paths));
        drop(told);
        assert!(!hand_over(&place, &paths));
        fs::remove_file(place).unwrap();
    }
}
