//! All of it happens in a folder of its own among what is temporary. Whether the disk itself, or a folder with others in it, may be taken
//! away is only asked (`Reach::itself`) and never tried: were the answer wrong, the test would do it.
use super::*;
use reach::Said;
use serde_json::{Value, json};
use std::path::PathBuf;
use std::sync::mpsc;
use std::time::Duration;

struct Tried {
    disk: Arc<Disk>,
    files: Files,
    watching: Watching,
    folder: PathBuf,
}
/// `app/` is the app, `kept/` what it stores, and it is said to `read/` and `write/`.
fn tried(name: &str) -> Tried {
    let folder = std::env::temp_dir().join(format!("okeru-disk-{name}-{}", std::process::id()));
    for one in ["app", "kept", "read", "write", "other"] {
        fs::create_dir_all(folder.join(one)).unwrap();
        fs::write(folder.join(one).join("a.txt"), one).unwrap();
    }
    let folder = PathBuf::from(written(&folder.canonicalize().unwrap()));
    tried_in(folder, &["read"], &["write"])
}
fn tried_in(folder: PathBuf, read: &[&str], write: &[&str]) -> Tried {
    let all = |names: &[&str]| -> Vec<Said> {
        let said = names.iter().map(|name| {
            let text = if *name == "all" {
                "all".into()
            } else {
                written(&folder.join(name))
            };
            Said::try_from(DiskPath::try_from(text).unwrap()).unwrap()
        });
        said.collect()
    };
    let rules = Rules {
        read: all(read),
        write: all(write),
    };
    let disk = Arc::new(Disk::new(rules, &folder.join("app"), &folder.join("kept")));
    Tried {
        files: Files::new(Some(disk.clone())),
        disk,
        watching: Watching::default(),
        folder,
    }
}
impl Tried {
    fn end(self) {
        fs::remove_dir_all(&self.folder).unwrap();
    }
    fn at(&self, name: &str) -> String {
        // Windows has other lines between the names
        written(&self.folder.join(name).components().collect::<PathBuf>())
    }
    fn ask(&self, question: Value) -> (u16, Value) {
        let answer = self
            .disk
            .answer(asked(question), &self.files, &self.watching, |_| {});
        let body = answer.body();
        let value = serde_json::from_slice(body)
            .unwrap_or_else(|_| String::from_utf8_lossy(body).into_owned().into());
        (answer.status().as_u16(), value)
    }
    /// With `path`, and whatever else it takes.
    fn status(&self, what: &str, path: &str) -> u16 {
        let path = self.at(path);
        let question = match what {
            "list" => json!({ "do": what, "path": path, "deep": true, "skip": [] }),
            "read" => json!({ "do": what, "path": path, "from": 0, "length": null }),
            "watch" => json!({ "do": what, "path": path, "skip": [] }),
            "handle" => json!({ "do": what, "path": path, "isFolder": true }),
            _ => json!({ "do": what, "path": path }),
        };
        self.ask(question).0
    }
    fn go(&self, what: &str, from: &str, to: &str) -> u16 {
        let (from, to) = (self.at(from), self.at(to));
        let question = json!({ "do": what, "from": from, "to": to, "replace": false });
        self.ask(question).0
    }
    fn write(&self, path: &str, since: Option<u64>) -> (u16, u64) {
        let how = json!({ "path": self.at(path), "append": false, "since": since });
        let how = serde_json::from_value(how).unwrap();
        let answer = self.disk.write(&how, b"new");
        let at = serde_json::from_slice(answer.body()).unwrap_or_default();
        (answer.status().as_u16(), at)
    }
    fn number(&self, name: &str) -> FileNumber {
        let question = json!({ "do": "handle", "path": self.at(name), "isFolder": true });
        serde_json::from_value(self.ask(question).1["number"].clone()).unwrap()
    }
}
/// `do` is what the page asks, and the others are what it says of it.
fn asked(mut question: Value) -> Question {
    let all = question.as_object_mut().unwrap();
    let what = all.remove("do").unwrap();
    serde_json::from_value(json!({ what.as_str().unwrap(): question })).unwrap()
}
fn inside(value: Value) -> crate::host::asked::Inside {
    serde_json::from_value(value).unwrap()
}

#[test]
fn only_what_was_said_is_read_and_written() {
    let one = tried("said");
    for (path, read, write) in [
        ("read/a.txt", 200, 403),
        ("write/a.txt", 200, 200),
        ("other/a.txt", 403, 403),
        // Whether it is there is not told either
        ("other/none.txt", 403, 403),
        ("read/none.txt", 404, 403),
        ("write/new.txt", 404, 200),
        ("kept/a.txt", 403, 403),
    ] {
        assert_eq!(one.status("read", path), read, "{path}");
        assert_eq!(one.write(path, None).0, write, "{path}");
    }
    let (_, place) = one.ask(json!({ "do": "place", "name": "data" }));
    assert_eq!(place, one.at("kept/files"));
    assert_eq!(one.write("kept/files/a.txt", None).0, 200);
    for what in ["list", "about", "watch", "handle"] {
        assert_eq!(one.status(what, "other"), 403, "{what}");
        assert_eq!(one.status(what, "read"), 200, "{what}");
    }
    for what in ["makeFolder", "throwAway", "delete"] {
        assert_eq!(one.status(what, "read/a.txt"), 403, "{what}");
        assert_eq!(one.status(what, "other/a.txt"), 403, "{what}");
    }
    assert_eq!(one.go("copy", "read/a.txt", "write/b.txt"), 200);
    assert_eq!(one.go("copy", "other/a.txt", "write/c.txt"), 403);
    assert_eq!(one.go("copy", "write/a.txt", "other/c.txt"), 403);
    assert_eq!(one.go("move", "read/a.txt", "write/c.txt"), 403);
    assert_eq!(one.go("move", "write/b.txt", "read/c.txt"), 403);
    assert_eq!(fs::read(one.at("other/a.txt")).unwrap(), b"other");
    one.end();
}

#[test]
fn a_path_is_whole_and_has_no_way_up() {
    let one = tried("up");
    for path in [
        format!("{}/../other/a.txt", one.at("read")),
        "read/a.txt".into(),
        "~/a.txt".into(),
        "file:///etc/passwd".into(),
    ] {
        let question = json!({ "do": "read", "path": path, "from": 0, "length": null });
        assert_eq!(one.ask(question).0, 400, "{path}");
    }
    assert!(DiskPath::try_from("/a\0b".to_owned()).is_err());
    for wrong in ["../a", "documents/../..", "here", "", "homes/a"] {
        let said: Result<Said, _> = serde_json::from_value(json!(wrong));
        assert!(said.is_err(), "{wrong}");
    }
    let said: Said = serde_json::from_value(json!("documents/Notes")).unwrap();
    assert_eq!(said, Said::In(Place::Documents, "Notes".into()));
    one.end();
}

#[cfg(unix)]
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
#[cfg(unix)]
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
    assert!(one.files.within(folder, &new).is_err());
    assert!(one.files.inside(folder).is_err());
    assert!(one.files.read(file, Range::default()).is_err());
    assert!(one.files.write(file, b"bad").is_err());
    let question = json!({ "do": "path", "number": folder, "remember": true });
    assert_eq!(one.ask(question).0, 403);
    assert_eq!(one.status("list", "other"), 403);
    assert!(one.files.read(stays, Range::default()).is_ok());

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
#[cfg(unix)]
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

#[cfg(unix)]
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

/// Such as the folder of the person, when the app may write to one in it that is not there yet.
#[test]
fn a_folder_that_was_said_can_be_made_through_a_handle() {
    let one = tried("made");
    let both = tried_in(one.folder.clone(), &[], &["write", "write/new"]);
    let new = json!({ "name": "new", "create": true, "isFolder": true });
    let folder = both.number("write");
    assert!(both.files.within(folder, &inside(new)).is_ok());
    let gone = inside(json!({ "name": "new", "recursive": true }));
    assert!(both.files.remove(folder, &gone).is_err());
    one.end();
}

/// To read a pipe would wait for ever, and all others with it.
#[cfg(unix)]
#[test]
fn a_pipe_is_no_file() {
    let one = tried("pipe");
    let made = std::process::Command::new("mkfifo")
        .arg(one.at("write/pipe"))
        .status();
    assert!(made.unwrap().success());
    let pipe = one.files.give(&one.folder.join("write/pipe"));
    assert!(one.files.read(pipe, Range::default()).is_err());
    assert_ne!(one.status("read", "write/pipe"), 200);
    one.end();
}

/// With links on the way to what the app stores, the page must not put its own in the place of one of them.
#[cfg(unix)]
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
fn many_who_write_one_file_do_not_mix_it() {
    let one = tried("many");
    let path = one.at("write/a.txt");
    let how = json!({ "path": path, "append": false, "since": null });
    std::thread::scope(|threads| {
        for letter in b"abcd" {
            let (one, how) = (&one, how.clone());
            threads.spawn(move || {
                let how: Writing = serde_json::from_value(how).unwrap();
                for _ in 0..10 {
                    let status = one.disk.write(&how, &vec![*letter; 300_000]).status();
                    // Windows may not let two take its place at the same time
                    assert!(cfg!(windows) || status == 200, "{status}");
                }
            });
        }
    });
    let all = fs::read(&path).unwrap();
    assert_eq!(all.len(), 300_000);
    assert!(all.iter().all(|letter| *letter == all[0]));
    // Nothing is left beside it
    assert_eq!(fs::read_dir(one.at("write")).unwrap().count(), 1);
    // A name may be as long as the system lets it be
    if cfg!(unix) {
        assert_eq!(
            one.write(&format!("write/{}", "n".repeat(250)), None).0,
            200
        );
    }
    one.end();
}

#[test]
fn a_copy_takes_the_place_only_when_it_is_whole() {
    let one = tried("copies");
    let (from, to) = (one.at("write/a.txt"), one.at("write/same.txt"));
    fs::hard_link(&from, &to).unwrap();
    let question = json!({ "do": "copy", "from": from, "to": to, "replace": true });
    assert_eq!(one.ask(question).0, 200);
    assert_eq!(fs::read(&from).unwrap(), b"write");
    assert_eq!(fs::read(&to).unwrap(), b"write");
    assert_eq!(one.go("copy", "read/a.txt", "write/same.txt"), 422);
    one.end();
}

#[cfg(windows)]
#[test]
fn names_that_windows_reads_in_another_way_are_refused() {
    let one = tried("names");
    for name in [
        r"write\*",
        r"write\a.txt.",
        r"write\a.txt ",
        "kept.",
        r"write\?.txt",
    ] {
        for what in ["throwAway", "delete"] {
            assert_eq!(one.status(what, name), 400, "{what} {name}");
        }
    }
    assert_eq!(one.status("throwAway", r"write\none.txt"), 404);
    let question = json!({ "do": "forget", "path": r"\\okeru.invalid\a\b" });
    assert_eq!(one.ask(question).0, 200);
    one.end();
}

#[test]
fn the_app_itself_is_never_changed() {
    let one = tried("closed");
    let all = tried_in(one.folder.clone(), &["all"], &["all"]);
    assert_eq!(all.write("other/a.txt", None).0, 200);
    for path in ["app/a.txt", "app/okeru.json", "kept/chosen.json"] {
        assert_eq!(all.write(path, None).0, 403, "{path}");
    }
    let may_go = |path: String| {
        let path = DiskPath::try_from(path).unwrap();
        all.disk.reach.itself(&path).is_ok()
    };
    assert!(may_go(all.at("other")));
    for path in [all.at("app"), all.at("kept"), written(&all.folder)] {
        assert!(!may_go(path.clone()), "{path}");
        assert!(!all.disk.may_change(Path::new(&path), true), "{path}");
    }
    let disk = all.folder.ancestors().last().unwrap();
    assert!(!may_go(written(disk)));
    // Nor through a handle
    let files = Files::new(Some(Arc::new(Disk::new(
        Rules::default(),
        &one.folder.join("app"),
        &one.folder.join("kept"),
    ))));
    let app = files.give(&one.folder.join("app"));
    let new = inside(json!({ "name": "new", "create": true }));
    assert!(files.within(app, &new).is_err());
    let there = inside(json!({ "name": "a.txt" }));
    assert!(files.remove(app, &there).is_err());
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
    assert!(one.files.read(file, Range::default()).is_ok());
    assert!(one.files.write(file, b"").is_err());
    assert!(one.files.within(read, &new).is_err());
    assert!(one.files.remove(read, &there).is_err());
    // And its path is no way to more
    let (_, path) = one.ask(json!({ "do": "path", "number": file, "remember": true }));
    assert_eq!(path, one.at("read/a.txt"));
    assert_eq!(one.write("read/a.txt", None).0, 403);
    assert!(one.files.within(one.number("write"), &new).is_ok());
    one.end();
}

#[test]
fn what_the_person_has_chosen_stays_chosen() {
    let one = tried("chosen");
    let number = one.files.give(&one.folder.join("other"));
    assert_eq!(one.status("list", "other"), 403);
    let (_, path) = one.ask(json!({ "do": "path", "number": number, "remember": true }));
    assert_eq!(path, one.at("other"));
    assert_eq!(one.write("other/a.txt", None).0, 200);

    let again = tried_in(one.folder.clone(), &[], &[]);
    let (_, all) = again.ask(json!({ "do": "remembered" }));
    assert_eq!(all, json!([one.at("other")]));
    assert_eq!(again.write("other/a.txt", None).0, 200);
    assert_eq!(again.status("forget", "other"), 200);
    assert_eq!(again.write("other/a.txt", None).0, 403);
    assert_eq!(again.ask(json!({ "do": "remembered" })).1, json!([]));
    one.end();
}

#[test]
fn a_file_that_another_app_has_written_stays() {
    let one = tried("since");
    let (_, at) = one.write("write/a.txt", None);
    let (status, at) = one.write("write/a.txt", Some(at));
    assert_eq!(status, 200);
    std::thread::sleep(Duration::from_millis(30));
    fs::write(one.at("write/a.txt"), "theirs").unwrap();
    assert_eq!(one.write("write/a.txt", Some(at)).0, 410);
    assert_eq!(fs::read(one.at("write/a.txt")).unwrap(), b"theirs");
    let how = json!({ "path": one.at("write/a.txt"), "append": true, "since": null });
    let how = serde_json::from_value(how).unwrap();
    assert_eq!(one.disk.write(&how, b"+").status(), 200);
    assert_eq!(fs::read(one.at("write/a.txt")).unwrap(), b"theirs+");
    one.end();
}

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
    let reach = one.disk.reach.clone();
    let watched = watch::watch(reach, &folder.canonicalize().unwrap(), skip, move |news| {
        let _ = give.send(serde_json::to_value(news).unwrap());
    });
    let watched = watched.unwrap();
    // A Mac may still tell of what was before
    std::thread::sleep(Duration::from_secs(1));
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

/// What the person gave is that file for as long as the app is open, in this window and in those that it is sent to.
#[test]
fn a_handle_is_the_same_in_another_window() {
    let one = tried("sent");
    let path = one.folder.join("other/a.txt");
    let disk = || Some(one.disk.clone());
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

#[cfg(unix)]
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

#[test]
fn a_file_is_written_bit_by_bit() {
    let one = tried("drafts");
    let drafts = Drafts::default();
    let step = |step: Value, bytes: &[u8]| {
        let answer = one
            .disk
            .draft(serde_json::from_value(step).unwrap(), bytes, &drafts);
        let value: Value = serde_json::from_slice(answer.body()).unwrap_or_default();
        (answer.status().as_u16(), value)
    };
    let begin = |path: &str| step(json!({ "begin": { "path": one.at(path) } }), b"");
    let add = |number: &Value, bytes| step(json!({ "add": { "number": number } }), bytes).0;
    let finish = |number: &Value, since: Option<u64>| {
        step(
            json!({ "finish": { "number": number, "since": since } }),
            b"",
        )
    };
    let text = |path| fs::read_to_string(one.at(path)).unwrap();
    let left = || fs::read_dir(one.at("write")).unwrap().count();

    let (status, number) = begin("write/a.txt");
    assert_eq!(status, 200);
    assert_eq!(add(&number, b"one"), 200);
    assert_eq!(add(&number, b"two"), 200);
    // Until the end, the one before is there
    assert_eq!(text("write/a.txt"), "write");
    let (status, at) = finish(&number, None);
    assert_eq!((status, text("write/a.txt").as_str()), (200, "onetwo"));
    assert_eq!(finish(&number, None).0, 400);
    assert_eq!(add(&number, b"more"), 400);

    // Somebody else has written it
    let (_, number) = begin("write/a.txt");
    assert_eq!(finish(&number, at.as_u64().map(|at| at + 1)).0, 410);
    let (_, number) = begin("write/a.txt");
    assert_eq!(finish(&number, at.as_u64()).0, 200);
    assert_eq!(text("write/a.txt"), "");
    assert_eq!(left(), 1);

    // It is given up, or the page is gone
    let (_, number) = begin("write/new.txt");
    assert_eq!(left(), 2);
    assert_eq!(step(json!({ "drop": { "number": number } }), b"").0, 200);
    assert_eq!(left(), 1);
    begin("write/new.txt");
    drafts.clear();
    assert_eq!(left(), 1);

    for path in ["read/a.txt", "other/a.txt", "kept/a.txt"] {
        assert_eq!(begin(path).0, 403, "{path}");
    }
    assert_eq!(begin("write/none/a.txt").0, 404);
    fs::create_dir(one.at("write/sub")).unwrap();
    assert_eq!(begin("write/sub").0, one.write("write/sub", None).0);
    // The folder is another one in the end. Windows moves none that has an open file in it, as the draft is
    #[cfg(unix)]
    {
        let (_, number) = begin("write/sub/a.txt");
        fs::rename(one.at("write/sub"), one.at("write/moved")).unwrap();
        assert_ne!(finish(&number, None).0, 200);
    }
    one.end();
}
/// The page can see the draft, and put something else in its place or in the place of its folder.
#[cfg(unix)]
#[test]
fn a_draft_leads_nowhere_else() {
    use std::os::unix::fs::{PermissionsExt, symlink};
    let one = tried("led");
    let drafts = Drafts::default();
    let step = |step: Value| {
        let step = serde_json::from_value(step).unwrap();
        let answer = one.disk.draft(step, b"", &drafts);
        let value: Value = serde_json::from_slice(answer.body()).unwrap_or_default();
        (answer.status().as_u16(), value)
    };
    let begin = |path: &str| step(json!({ "begin": { "path": one.at(path) } })).1;
    let finish = |number: &Value| step(json!({ "finish": { "number": number } })).0;
    let draft_in = |folder: &str| {
        let mut all = fs::read_dir(one.at(folder)).unwrap().map(Result::unwrap);
        all.find(|one| one.file_name().to_string_lossy().ends_with(".part"))
            .unwrap()
            .path()
    };
    let outside = PathBuf::from(one.at("other/a.txt"));
    let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;
    fs::set_permissions(&outside, fs::Permissions::from_mode(0o600)).unwrap();
    fs::set_permissions(one.at("write/a.txt"), fs::Permissions::from_mode(0o666)).unwrap();

    let number = begin("write/a.txt");
    let draft = draft_in("write");
    fs::remove_file(&draft).unwrap();
    symlink(&outside, &draft).unwrap();
    assert_eq!(finish(&number), 403);
    assert_eq!(mode(&outside), 0o600);
    assert!(
        !fs::symlink_metadata(one.at("write/a.txt"))
            .unwrap()
            .is_symlink()
    );
    fs::remove_file(&draft).unwrap();

    fs::create_dir(one.at("write/sub")).unwrap();
    let number = begin("write/sub/a.txt");
    let same = Path::new(&one.at("other")).join(draft_in("write/sub").file_name().unwrap());
    fs::write(&same, "of somebody else").unwrap();
    fs::rename(one.at("write/sub"), one.at("write/moved")).unwrap();
    symlink(one.at("other"), one.at("write/sub")).unwrap();
    assert_eq!(step(json!({ "drop": { "number": number } })).0, 200);
    assert!(same.exists());

    // Nobody who has looked at a place is still about to use it
    let number = begin("write/a.txt");
    let turn = one.disk.together();
    std::thread::scope(|scope| {
        let finished = scope.spawn(|| {
            let step = serde_json::from_value(json!({ "finish": { "number": number } })).unwrap();
            one.disk.draft(step, b"", &drafts).status().as_u16()
        });
        std::thread::sleep(Duration::from_millis(200));
        assert!(!finished.is_finished());
        drop(turn);
        assert_eq!(finished.join().unwrap(), 200);
    });
    one.end();
}
