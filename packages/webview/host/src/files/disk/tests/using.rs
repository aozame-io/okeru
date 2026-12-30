//! What an app does with its folders.
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use super::*;

#[test]
fn a_folder_is_listed_copied_and_moved_whole() {
    let one = tried("whole");
    fs::create_dir_all(one.at("write/sub/深い")).unwrap();
    fs::create_dir_all(one.at("write/node_modules/x")).unwrap();
    fs::write(one.at("write/sub/深い/メモ.txt"), "memo").unwrap();
    let (_, rows) = one.ask(json!({
        "do": "list", "path": one.at("write"), "deep": true, "skip": ["node_modules"]
    }));
    let names = rows.as_array().unwrap().iter().map(|row| &row[0]);
    let mut names: Vec<_> = names.map(|name| name.as_str().unwrap()).collect();
    names.sort_unstable();
    let deep = PathBuf::from("sub").join("深い");
    let memo = deep.join("メモ.txt");
    let wanted = [
        "a.txt",
        "sub",
        deep.to_str().unwrap(),
        memo.to_str().unwrap(),
    ];
    assert_eq!(names, wanted);

    assert_eq!(one.go("copy", "write/sub", "write/two"), 200);
    assert_eq!(
        fs::read(one.at("write/two/深い/メモ.txt")).unwrap(),
        b"memo"
    );
    assert_eq!(one.go("copy", "write/sub", "write/two"), 422);
    assert_eq!(one.go("copy", "write/sub", "write/sub/in"), 400);
    assert_eq!(one.go("move", "write/sub", "write/sub/in"), 400);
    assert_eq!(one.go("move", "write/two", "write/three"), 200);
    assert_eq!(one.go("move", "write/three", "write/a.txt"), 422);
    assert_eq!(one.status("delete", "write/three"), 200);
    assert!(!Path::new(&one.at("write/three")).exists());
    // Only other letters. A Mac and Windows take both for one file
    assert_eq!(one.go("move", "write/a.txt", "write/A.txt"), 200);
    let names = fs::read_dir(one.at("write")).unwrap();
    assert!(names.flatten().any(|one| one.file_name() == "A.txt"));
    one.end();
}

#[test]
fn files_are_read_in_parts_and_together() {
    let one = tried("parts");
    fs::write(one.at("read/long"), "0123456789").unwrap();
    let part = |from: u64, length: Option<u64>| {
        let file = doing::open(&one.folder.join("read/long")).unwrap();
        doing::read(file, from, length).unwrap().bytes
    };
    assert_eq!(part(2, Some(3)), b"234");
    assert_eq!(part(8, None), b"89");
    assert_eq!(part(20, Some(3)), b"");
    let paths = ["read/long", "other/a.txt", "read/a.txt", "read"].map(|name| one.at(name));
    let question = asked(json!({ "do": "readAll", "paths": paths }));
    let answer = one.disk.answer(question, &one.files, &one.watching, |_| {});
    assert_eq!(answer.body().as_ref(), b"[10,null,4,null]\n0123456789read");
    one.end();
}

#[test]
fn changes_in_a_folder_are_told() {
    let one = tried("watch");
    let folder = one.folder.join("read");
    fs::create_dir_all(folder.join("skipped")).unwrap();
    let (give, take) = mpsc::channel();
    let skip = vec![EntryName::try_from("skipped".to_owned()).unwrap()];
    let reach = Arc::clone(&one.disk.reach);
    let watched = watch::watch(reach, &folder.canonicalize().unwrap(), skip, move |news| {
        let _ = give.send(serde_json::to_value(news).unwrap());
    });
    let watched = watched.unwrap();
    // A Mac may still tell of what was before
    thread::sleep(Duration::from_secs(1));
    while take.try_recv().is_ok() {}
    let until = |way: &str, change: &[&str]| {
        loop {
            let news = take.recv_timeout(Duration::from_secs(10));
            let news = news.unwrap_or_else(|_| panic!("{way} was not told to be {change:?}"));
            let changes = news["changes"].as_array().unwrap();
            assert!(!news.to_string().contains("skipped"), "{news}");
            if changes
                .iter()
                .any(|one| one[0] == way && change.contains(&one[1].as_str().unwrap()))
            {
                break;
            }
        }
    };
    fs::write(folder.join("skipped/no.txt"), "").unwrap();
    fs::write(folder.join("new.txt"), "").unwrap();
    until("new.txt", &["made"]);
    fs::write(folder.join("a.txt"), "other").unwrap();
    // A Mac tells of all that has happened to a file, also before
    until(
        "a.txt",
        if cfg!(target_os = "macos") {
            &["changed", "made"]
        } else {
            &["changed"]
        },
    );
    fs::create_dir(folder.join("sub")).unwrap();
    until("sub", &["made"]);
    fs::write(folder.join("sub/deep.txt"), "").unwrap();
    let deep = PathBuf::from("sub").join("deep.txt");
    until(&deep.to_string_lossy(), &["made"]);
    fs::rename(folder.join("new.txt"), folder.join("renamed.txt")).unwrap();
    until("renamed.txt", &["made"]);
    fs::remove_file(folder.join("a.txt")).unwrap();
    until("a.txt", &["gone"]);
    drop(watched);
    fs::write(folder.join("late.txt"), "").unwrap();
    let late = take.recv_timeout(Duration::from_secs(1));
    assert!(late.is_err(), "{late:?}");
    one.end();
}

/// A page that could change it between the look at who has signed it and its start would run what it wants.
#[test]
fn a_newer_version_that_waits_is_never_changed() {
    let one = tried("update");
    let all = tried_in(one.folder.clone(), &["all"], &["all"]);
    fs::create_dir(one.folder.join("kept/okeru-update")).unwrap();
    let waiting = "kept/okeru-update/newer.deb";
    fs::write(one.folder.join(waiting), "newer").unwrap();
    assert_eq!(all.write(waiting, None).0, 403);
    assert_eq!(all.write("kept/okeru-update/told.json", None).0, 403);
    for gone in [waiting, "kept/okeru-update"] {
        assert_eq!(all.status("delete", gone), 403);
        assert_eq!(all.go("move", gone, "other/gone"), 403);
        assert_eq!(all.go("copy", "other/a.txt", gone), 403);
    }
    one.end();
}

#[test]
fn a_handle_may_do_what_its_path_may() {
    let one = tried("handle");
    let there = inside(json!({ "name": "a.txt" }));
    let new = inside(json!({ "name": "new", "create": true }));
    let read = one.number("read");
    let path = one.files.within(read, &there).unwrap();
    let given = serde_json::to_value(Given::inside(&one.files, read, &path)).unwrap();
    let file: FileNumber = serde_json::from_value(given["number"].clone()).unwrap();
    one.files.read(file, Range::default()).unwrap();
    assert!(one.files.write(file, b"").is_err());
    one.files.within(read, &new).unwrap_err();
    assert!(one.files.remove(read, &there).is_err());
    // And its path is no way to more
    let (_, path) = one.ask(json!({ "do": "path", "number": file, "remember": true }));
    assert_eq!(path, one.at("read/a.txt"));
    assert_eq!(one.write("read/a.txt", None).0, 403);
    one.files.within(one.number("write"), &new).unwrap();
    one.end();
}

/// What the person gave is that file for as long as the app is open, in this window and in those that it is sent to.
#[test]
fn a_handle_is_the_same_in_another_window() {
    let one = tried("sent");
    let path = one.folder.join("other/a.txt");
    let disk = || Some(Arc::clone(&one.disk));
    let (here, there) = (Files::new(disk()), Files::new(disk()));
    let only_read = here.give_for_reading(&path);
    let handles = here.handles(&[only_read]).unwrap();
    let sent = there.take_over(&handles[0]);
    assert_eq!(
        there.read(sent, Range::default()).unwrap().0.bytes,
        b"other"
    );
    for refused in [there.write(sent, b"b"), there.overwrite(sent, b"b")] {
        assert_eq!(refused.unwrap_err().kind(), ErrorKind::PermissionDenied);
    }
    // It gives no more to a window that has less, and takes nothing from one that has more
    let own = here.give(&path);
    here.take_over(&handles[0]);
    here.write(own, b"c").unwrap();
    let handles = here.handles(&[own]).unwrap();
    there.overwrite(there.take_over(&handles[0]), b"d").unwrap();
    assert_eq!(fs::read(&path).unwrap(), b"d");
    one.end();
}
