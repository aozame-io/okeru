//! All of it happens in a folder of its own among what is temporary. Whether the disk itself, or a folder with others in it, may be taken
//! away is only asked (`Reach::itself`) and never tried: were the answer wrong, the test would do it.
use super::*;
use reach::Said;
use serde_json::{Value, json};
use std::path::PathBuf;
use std::sync::mpsc;
use std::time::Duration;

struct Tried {
    disk: Disk,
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
    let disk = Disk::new(rules, &folder.join("app"), &folder.join("kept"));
    Tried {
        disk,
        files: Files::default(),
        watching: Watching::default(),
        folder,
    }
}
impl Tried {
    fn end(self) {
        fs::remove_dir_all(&self.folder).unwrap();
    }
    fn at(&self, name: &str) -> String {
        written(&self.folder.join(name))
    }
    fn ask(&self, question: Value) -> (u16, Value) {
        let question = serde_json::from_value(question).unwrap();
        let answer = self
            .disk
            .answer(question, &self.files, &self.watching, |_| {});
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
fn inside(value: Value) -> crate::asked::Inside {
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

/// A page that may write to one folder must not put a link in its place that leads out.
#[cfg(unix)]
#[test]
fn a_link_in_the_place_of_a_folder_is_not_that_folder() {
    let one = tried("place");
    std::os::unix::fs::symlink(one.at("other"), one.at("write/out")).unwrap();
    let both = tried_in(one.folder.clone(), &[], &["write", "read"]);
    assert_eq!(both.status("read", "read/a.txt"), 200);
    assert_eq!(both.status("delete", "read"), 200);
    assert_eq!(both.go("move", "write/out", "read"), 200);
    assert_eq!(both.status("read", "read/a.txt"), 403);
    assert_eq!(both.write("read/a.txt", None).0, 403);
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
        assert!(!all.disk.is_touchable(Path::new(&path)), "{path}");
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
    assert!(one.files.read(file).is_ok());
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
    assert_eq!(one.write("write/a.txt", Some(at)).0, 412);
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
        doing::read(&one.folder.join("read/long"), from, length).unwrap()
    };
    assert_eq!(part(2, Some(3)), b"234");
    assert_eq!(part(8, None), b"89");
    assert_eq!(part(20, Some(3)), b"");
    let paths = ["read/long", "other/a.txt", "read/a.txt", "read"].map(|name| one.at(name));
    let question = serde_json::from_value(json!({ "do": "readAll", "paths": paths })).unwrap();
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
    let watched = watch::watch(&folder.canonicalize().unwrap(), skip, move |news| {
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
