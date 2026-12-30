//! Files that are written, whole or bit by bit.
use std::thread;
use std::time::Duration;

use super::*;

#[test]
fn many_who_write_one_file_do_not_mix_it() {
    let one = tried("many");
    let path = one.at("write/a.txt");
    let how = json!({ "path": path, "append": false, "since": null });
    thread::scope(|threads| {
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

#[test]
fn a_file_that_another_app_has_written_stays() {
    let one = tried("since");
    let (_, at) = one.write("write/a.txt", None);
    let (status, at) = one.write("write/a.txt", Some(at));
    assert_eq!(status, 200);
    thread::sleep(Duration::from_millis(30));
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
    use std::os::unix::fs::{PermissionsExt as _, symlink};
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
    thread::scope(|scope| {
        let finished = scope.spawn(|| {
            let step = serde_json::from_value(json!({ "finish": { "number": number } })).unwrap();
            one.disk.draft(step, b"", &drafts).status().as_u16()
        });
        thread::sleep(Duration::from_millis(200));
        assert!(!finished.is_finished());
        drop(turn);
        assert_eq!(finished.join().unwrap(), 200);
    });
    one.end();
}
