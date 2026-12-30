//! Links, which could lead to where nobody may go.
use std::time::Duration;

use super::*;

#[test]
fn a_link_leads_nowhere_else() {
    use std::os::unix::fs::symlink;
    let one = tried("link");
    symlink(one.at("other"), one.at("write/out")).unwrap();
    symlink(one.at("other/a.txt"), one.at("write/file")).unwrap();
    symlink(one.at("other/none"), one.at("write/none")).unwrap();
    symlink(one.at("read"), one.at("write/in")).unwrap();
    for path in [
        "write/out/a.txt",
        "write/file",
        "write/out/new",
        "write/none",
    ] {
        assert_ne!(one.status("read", path), 200, "{path}");
        assert_ne!(one.write(path, None).0, 200, "{path}");
    }
    assert!(!Path::new(&one.at("other/none")).exists());
    assert_eq!(one.status("delete", "write/out/a.txt"), 403);
    assert_eq!(one.status("makeFolder", "write/out/new"), 403);
    assert_eq!(one.status("read", "write/in/a.txt"), 200);
    assert_eq!(one.write("write/in/a.txt", None).0, 403);
    let question = json!({ "do": "list", "path": one.at("write"), "deep": true, "skip": [] });
    let (_, rows) = one.ask(question);
    let rows = rows.as_array().unwrap();
    let row = |name: &str| rows.iter().find(|row| row[0] == name).unwrap();
    assert_eq!(row("out")[1], "other");
    assert_eq!(*row("file"), json!(["file", "other", 0, 0, true, false]));
    assert_eq!(row("in")[1], "folder");
    assert_eq!(rows.len(), 5);
    // The link goes, and what it leads to stays
    assert_eq!(one.status("delete", "write/out"), 200);
    assert_eq!(fs::read(one.at("other/a.txt")).unwrap(), b"other");
    one.end();
}

/// A page that may write to one folder must not put a link in its place that leads out: the next time, that would be the folder.
#[test]
fn a_link_in_the_place_of_a_folder_is_not_that_folder() {
    let one = tried("place");
    std::os::unix::fs::symlink(one.at("other"), one.at("write/out")).unwrap();
    fs::create_dir(one.at("write/sub")).unwrap();
    fs::write(one.at("write/sub/a.txt"), "sub").unwrap();
    for root in ["write", "read"] {
        assert_eq!(one.status("delete", root), 403, "{root}");
        assert_eq!(one.go("move", root, "write/x"), 403, "{root}");
    }
    let (_, own) = one.ask(json!({ "do": "place", "name": "data" }));
    assert_eq!(own, one.at("kept/files"));
    assert_eq!(one.status("delete", "kept/files"), 403);

    // A handle is of the place, and not of what comes there
    let folder = one.number("write/sub");
    let file = one
        .files
        .within(folder, &inside(json!({ "name": "a.txt" })))
        .unwrap();
    let file = one.files.give(&file);
    let stays = one.files.give(&one.folder.join("write/a.txt"));
    assert_eq!(one.status("delete", "write/sub"), 200);
    assert_eq!(one.go("move", "write/out", "write/sub"), 200);
    assert_eq!(one.status("read", "write/sub/a.txt"), 403);
    let new = inside(json!({ "name": "new", "create": true }));
    one.files.within(folder, &new).unwrap_err();
    one.files.inside(folder).unwrap_err();
    one.files.read(file, Range::default()).unwrap_err();
    assert!(one.files.write(file, b"bad").is_err());
    let question = json!({ "do": "path", "number": folder, "remember": true });
    assert_eq!(one.ask(question).0, 403);
    assert_eq!(one.status("list", "other"), 403);
    one.files.read(stays, Range::default()).unwrap();

    // The folder of the app is no link either
    fs::remove_dir(one.at("kept/files")).unwrap();
    std::os::unix::fs::symlink(one.at("other"), one.at("kept/files")).unwrap();
    let again = tried_in(one.folder.clone(), &[], &[]);
    assert_eq!(again.write("kept/files/a.txt", None).0, 403);
    assert_eq!(again.write("other/a.txt", None).0, 403);
    assert_eq!(fs::read(one.at("other/a.txt")).unwrap(), b"other");
    one.end();
}

/// While one thread changes a folder for a link and back, no other gets through it.
#[test]
fn a_link_never_comes_between_the_look_and_the_use() {
    let one = tried("race");
    std::os::unix::fs::symlink(one.at("other"), one.at("write/link")).unwrap();
    fs::create_dir(one.at("write/folder")).unwrap();
    fs::write(one.at("write/folder/a.txt"), "own").unwrap();
    let is_over = std::sync::atomic::AtomicBool::new(false);
    std::thread::scope(|threads| {
        threads.spawn(|| {
            while !is_over.load(Ordering::Relaxed) {
                one.go("move", "write/folder", "write/d");
                one.go("move", "write/d", "write/folder");
                one.go("move", "write/link", "write/d");
                one.go("move", "write/d", "write/link");
            }
        });
        // It would make the folder where the link is to come, so all of these need one that is there
        threads.spawn(|| {
            while !is_over.load(Ordering::Relaxed) {
                one.write("write/d/a.txt", None);
                one.go("copy", "write/d", "write/copied");
                one.status("delete", "write/copied");
                one.status("delete", "write/d/a.txt");
            }
        });
        let ask = json!({ "do": "readAll", "paths": [one.at("write/d/a.txt")] });
        let begun = std::time::Instant::now();
        while begun.elapsed() < Duration::from_secs(2) {
            let question = asked(ask.clone());
            let answer = one.disk.answer(question, &one.files, &one.watching, |_| {});
            if answer.body().ends_with(b"other") {
                is_over.store(true, Ordering::Relaxed);
                panic!("it was read through the link");
            }
        }
        is_over.store(true, Ordering::Relaxed);
    });
    assert_eq!(fs::read_dir(one.at("other")).unwrap().count(), 1);
    assert_eq!(fs::read(one.at("other/a.txt")).unwrap(), b"other");
    one.end();
}

#[test]
fn a_link_that_is_copied_stays_a_link() {
    let one = tried("relink");
    std::os::unix::fs::symlink("a.txt", one.at("write/link")).unwrap();
    fs::create_dir(one.at("write/sub")).unwrap();
    fs::rename(one.at("write/link"), one.at("write/sub/link")).unwrap();
    assert_eq!(one.go("copy", "write/sub", "write/two"), 200);
    let leads = fs::read_link(one.at("write/two/link")).unwrap();
    assert_eq!(leads, Path::new("a.txt"));
    one.end();
}

/// With links on the way to what the app stores, the page must not put its own in the place of one of them.
#[test]
fn links_to_what_is_closed_stay() {
    use std::os::unix::fs::symlink;
    let one = tried("ways");
    fs::create_dir_all(one.at("dots/config/app")).unwrap();
    symlink("dots/config", one.at("middle")).unwrap();
    symlink(one.at("middle"), one.at("config")).unwrap();
    let rules = Rules {
        read: vec![],
        write: vec![Said::All],
    };
    let disk = Disk::new(
        rules,
        &one.folder.join("app"),
        &one.folder.join("config/app"),
    );
    for name in ["config", "middle", "dots", "dots/config", "dots/config/app"] {
        let path = DiskPath::try_from(one.at(name)).unwrap();
        assert!(disk.reach.itself(&path).is_err(), "{name}");
    }
    one.end();
}

#[test]
fn a_link_in_the_place_of_what_was_sent_or_opened_leads_nowhere() {
    use crate::app::launch::{Begin, Launches};
    use crate::host::asked::{Arrived, Launched};
    use crate::host::mail::Mail;
    let one = tried("later");
    let secret = one.folder.join("kept/a.txt");
    let path = one.folder.join("other/a.txt");
    let disk = || Some(one.disk.clone());
    let (here, there) = (Files::new(disk()), Files::new(disk()));
    let launches = Launches::default();
    let begin = Begin {
        page: "/".into(),
        paths: vec![path.clone()],
    };
    launches.add(Launched::new(&there, begin));
    let mail = Mail::default();
    let handles = here.handles(&[here.give(&path)]).unwrap();
    mail.put("1".to_owned().try_into().unwrap(), handles, drop);
    // The page there has not asked for them yet
    fs::remove_file(&path).unwrap();
    std::os::unix::fs::symlink(&secret, &path).unwrap();
    let arrived = Arrived::new(&there, mail.hand().unwrap());
    let arrived = serde_json::to_value(arrived).unwrap();
    let opened = serde_json::to_value(launches.take(true)).unwrap();
    for number in [&arrived["files"][0], &opened[0]["files"][0]] {
        let number = serde_json::from_value(number["number"].clone()).unwrap();
        assert_eq!(
            there.read(number, Range::default()).unwrap_err().kind(),
            ErrorKind::PermissionDenied
        );
        assert!(there.write(number, b"mine").is_err());
    }
    assert_eq!(fs::read(&secret).unwrap(), b"kept");
    one.end();
}
