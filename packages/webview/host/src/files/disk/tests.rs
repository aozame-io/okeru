//! All of it happens in a folder of its own among what is temporary. Whether the disk itself, or a folder with others in it, may be taken
//! away is only asked (`Reach::itself`) and never tried: were the answer wrong, the test would do it.
#[cfg(unix)]
mod links;
mod using;
mod writing;

use std::path::PathBuf;
#[cfg(unix)]
use std::process::Command;
use std::{env, process};

use reach::Said;
use serde_json::{Value, json};

use super::reach::Place;
use super::*;
use crate::files::FileNumber;
use crate::host::asked::Inside;

struct Tried {
    disk: Arc<Disk>,
    files: Files,
    watching: Watching,
    folder: PathBuf,
}

/// `app/` is the app, `kept/` what it stores, and it is said to `read/` and `write/`.
fn tried(name: &str) -> Tried {
    let folder = env::temp_dir().join(format!("okeru-disk-{name}-{}", process::id()));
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
        files: Files::new(Some(Arc::clone(&disk))),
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

fn inside(value: Value) -> Inside {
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
    DiskPath::try_from("/a\0b".to_owned()).unwrap_err();
    for wrong in ["../a", "documents/../..", "here", "", "homes/a"] {
        let said: Result<Said, _> = serde_json::from_value(json!(wrong));
        assert!(said.is_err(), "{wrong}");
    }
    let said: Said = serde_json::from_value(json!("documents/Notes")).unwrap();
    assert_eq!(said, Said::In(Place::Documents, "Notes".into()));
    one.end();
}

/// Such as the folder of the person, when the app may write to one in it that is not there yet.
#[test]
fn a_folder_that_was_said_can_be_made_through_a_handle() {
    let one = tried("made");
    let both = tried_in(one.folder.clone(), &[], &["write", "write/new"]);
    let new = json!({ "name": "new", "create": true, "isFolder": true });
    let folder = both.number("write");
    both.files.within(folder, &inside(new)).unwrap();
    let gone = inside(json!({ "name": "new", "recursive": true }));
    assert!(both.files.remove(folder, &gone).is_err());
    one.end();
}

/// To read a pipe would wait for ever, and all others with it.
#[cfg(unix)]
#[test]
fn a_pipe_is_no_file() {
    let one = tried("pipe");
    let made = Command::new("mkfifo").arg(one.at("write/pipe")).status();
    assert!(made.unwrap().success());
    let pipe = one.files.give(&one.folder.join("write/pipe"));
    one.files.read(pipe, Range::default()).unwrap_err();
    assert_ne!(one.status("read", "write/pipe"), 200);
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
    files.within(app, &new).unwrap_err();
    let there = inside(json!({ "name": "a.txt" }));
    assert!(files.remove(app, &there).is_err());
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
