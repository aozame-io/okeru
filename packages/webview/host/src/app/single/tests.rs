use std::path::PathBuf;
use std::sync::mpsc::Receiver;
#[cfg(target_os = "macos")]
use std::thread;
use std::{env, fs, process};

use super::*;

fn place(name: &str) -> PathBuf {
    // Linux may have one folder for the doors of all apps, so each test is an app of its own
    let id = format!("io.example.{name}{}", process::id());
    let folder = env::temp_dir().join(&id);
    fs::create_dir_all(&folder).unwrap();
    door::place(&AppId::try_from(id).unwrap(), &folder)
}

fn with(paths: &[&str]) -> Launch {
    Launch {
        paths: paths.iter().map(PathBuf::from).collect(),
        ..Launch::default()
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
        thread::sleep(Duration::from_millis(20));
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
            thread::spawn(move || match begin_at(&place, &with(&["/a"])) {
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
