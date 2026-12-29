//! An app that is opened again hands over to the one that runs, which then opens another window. On Linux two programs cannot use what the
//! web view stores at the same time, and everywhere two of them would each have a picture beside the clock. A Mac does this itself.
use crate::names::AppId;
use serde::{Deserialize, Serialize};
use std::io::{self, BufRead, BufReader, ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::{Duration, Instant};

#[cfg_attr(target_os = "linux", path = "single/linux.rs")]
#[cfg_attr(windows, path = "single/windows.rs")]
mod door;
pub use door::Door;

/// What the app is opened with.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct Launch {
    pub paths: Vec<PathBuf>,
    /// The person has only logged in.
    pub is_hidden: bool,
}

pub enum Begun {
    /// Nobody else runs, and those that come later find this one at its door.
    First(Door),
    /// The one that runs does the rest.
    HandedOver,
    /// The one that runs does not answer, or there can be no door. The app opens all the same.
    Alone,
}

const DONE: &[u8] = b"done";
/// Much longer than one needs that is not stuck.
const PATIENCE: Duration = Duration::from_secs(5);
const LARGEST: u64 = 1 << 20;

/// `folder`: where the app stores things.
pub fn begin(id: &AppId, folder: &Path, launch: &Launch) -> Begun {
    begin_at(&door::place(id, folder), launch)
}
fn begin_at(place: &Path, launch: &Launch) -> Begun {
    let end = Instant::now() + PATIENCE;
    loop {
        if hand_over(place, launch) {
            return Begun::HandedOver;
        }
        match Door::open(place) {
            Ok(Some(door)) => return Begun::First(door),
            // Somebody has it who was not there yet a moment ago, or who is just leaving
            Ok(None) if Instant::now() < end => std::thread::sleep(Duration::from_millis(50)),
            Ok(None) | Err(_) => return Begun::Alone,
        }
    }
}

/// Whether the one that runs has taken it. On a thread, for one that is stuck never answers.
fn hand_over(place: &Path, launch: &Launch) -> bool {
    let (place, launch) = (place.to_owned(), launch.clone());
    let (tell, told) = mpsc::channel();
    std::thread::spawn(move || {
        let hand = || -> io::Result<()> {
            let mut to = door::knock(&place)?;
            // In JSON no line ends within a text
            let mut text = serde_json::to_vec(&launch)?;
            text.push(b'\n');
            to.write_all(&text)?;
            let mut said = [0; DONE.len()];
            to.read_exact(&mut said)?;
            if said == DONE {
                Ok(())
            } else {
                Err(ErrorKind::InvalidData.into())
            }
        };
        let _ = tell.send(hand().is_ok());
    });
    told.recv_timeout(PATIENCE).unwrap_or(false)
}

/// `open` says whether it could be told.
pub fn listen(mut door: Door, open: impl Fn(Launch) -> bool + Clone + Send + 'static) {
    std::thread::spawn(move || {
        loop {
            let Ok(from) = door.next() else {
                // It must not run in a circle as fast as it can
                std::thread::sleep(Duration::from_millis(50));
                continue;
            };
            let open = open.clone();
            // Whoever says nothing holds up nobody else. Without an answer, the one that asks opens the app itself
            std::thread::spawn(move || answer(from, open));
        }
    });
}
fn answer(mut from: impl Read + Write, open: impl Fn(Launch) -> bool) -> io::Result<()> {
    let mut text = vec![];
    BufReader::new(Read::take(&mut from, LARGEST)).read_until(b'\n', &mut text)?;
    if open(serde_json::from_slice(&text)?) {
        from.write_all(DONE)?;
        // Windows may throw away what was not read yet, so the other one leaves first
        let _ = from.read(&mut [0]);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::Receiver;

    fn place(name: &str) -> PathBuf {
        // Linux may have one folder for the doors of all apps, so each test is an app of its own
        let id = format!("io.example.{name}{}", std::process::id());
        let folder = std::env::temp_dir().join(&id);
        std::fs::create_dir_all(&folder).unwrap();
        door::place(&AppId::try_from(id).unwrap(), &folder)
    }
    fn with(paths: &[&str]) -> Launch {
        Launch {
            paths: paths.iter().map(PathBuf::from).collect(),
            is_hidden: false,
        }
    }
    fn first(place: &Path) -> Receiver<Launch> {
        let Begun::First(door) = begin_at(place, &with(&[])) else {
            panic!("somebody is there");
        };
        let (tell, told) = mpsc::channel();
        listen(door, move |launch| tell.send(launch).is_ok());
        told
    }

    #[test]
    fn the_one_that_runs_is_given_the_files() {
        let place = place("given");
        assert!(!hand_over(&place, &with(&["/a"])));
        let told = first(&place);
        for launch in [with(&["/a/メモ.txt", "/b\n"]), with(&[])] {
            assert!(matches!(begin_at(&place, &launch), Begun::HandedOver));
            assert_eq!(told.recv().unwrap(), launch);
        }
        // What nobody could write by accident does not stop it, nor does one that says nothing
        let silent = door::knock(&place).unwrap();
        let mut other = knock(&place);
        other.write_all(b"nonsense\n").unwrap();
        drop(other);
        assert!(matches!(
            begin_at(&place, &with(&["/c"])),
            Begun::HandedOver
        ));
        assert_eq!(told.recv().unwrap(), with(&["/c"]));
        drop(silent);
        // The app is ending
        drop(told);
        assert!(!hand_over(&place, &with(&[])));
    }
    /// Between two of them, a door of Windows is closed for a moment.
    fn knock(place: &Path) -> impl Read + Write + use<> {
        let mut tries = (0..100).map(|_| {
            std::thread::sleep(Duration::from_millis(20));
            door::knock(place)
        });
        tries.find_map(Result::ok).unwrap()
    }

    #[test]
    fn of_those_that_open_together_only_one_stays() {
        let place = place("together");
        let (tell, told) = mpsc::channel();
        let all: Vec<_> = (0..8)
            .map(|_| {
                let (place, tell) = (place.clone(), tell.clone());
                std::thread::spawn(move || match begin_at(&place, &with(&["/a"])) {
                    Begun::First(door) => {
                        listen(door, move |launch| tell.send(launch).is_ok());
                        "first"
                    }
                    Begun::HandedOver => "handed over",
                    Begun::Alone => "alone",
                })
            })
            .collect();
        let mut all: Vec<_> = all.into_iter().map(|one| one.join().unwrap()).collect();
        all.sort_unstable();
        assert_eq!(all[0], "first");
        assert!(all[1..].iter().all(|one| *one == "handed over"), "{all:?}");
        assert_eq!(told.iter().take(7).count(), 7);
    }
}
