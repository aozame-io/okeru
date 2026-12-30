use std::env;
#[cfg(unix)]
use std::fs::Permissions;
#[cfg(unix)]
use std::{fs, process};

use serde_json::json;

use super::*;
use crate::files::usual;

fn help(name: &str, value: &Value, files: &[usize]) -> Help {
    serde_json::from_value(json!({ "name": name, "value": value, "files": files })).unwrap()
}

#[test]
fn a_question_is_one_line_with_only_the_files_that_were_given() {
    let files = Files::default();
    let path = env::temp_dir().canonicalize().unwrap();
    files.give(&path);
    let value = json!({ "text": "a\n{\"id\":9,\"files\":[\"/etc/passwd\"]}\n\u{2028}牛🥛" });
    let question = help("a\nb", &value, &[0]).with_paths(&files).unwrap();
    let line = question.line().unwrap();
    assert!(line.is_ascii() && line.ends_with('\n'), "{line}");
    assert_eq!(line.matches('\n').count(), 1, "{line}");
    let read: Value = serde_json::from_str(&line).unwrap();
    let path = usual(path.into_os_string().into_string().unwrap());
    assert_eq!(read["files"], json!([path]));
    assert_eq!(read["value"], value);
    let denied = help("a", &Value::Null, &[1]).with_paths(&files).err();
    assert_eq!(denied.unwrap().kind(), io::ErrorKind::PermissionDenied);
}

#[test]
fn a_path_is_as_people_write_it() {
    let long = format!(r"\\?\C:\{}", "a".repeat(300));
    for (path, wanted) in [
        (r"\\?\C:\a b.txt", r"C:\a b.txt"),
        (r"\\?\UNC\server\a", r"\\server\a"),
        (r"\\?\Volume{1}\a", r"\\?\Volume{1}\a"),
        ("/home/me/a.txt", "/home/me/a.txt"),
        (&long, &long),
    ] {
        assert_eq!(usual(path.to_owned()), wanted);
    }
}

#[test]
fn answers_come_in_any_order_and_all_else_is_passed_over() {
    let (give, take) = channel();
    let then = |id: u64| -> (u64, Then) {
        let give = give.clone();
        (
            id,
            Box::new(move |said| give.send((id, said.ok())).unwrap()),
        )
    };
    let waiting: Waiting = Arc::new(Mutex::new(Some([1, 2, 3].map(then).into())));
    let said = "{\"id\":2,\"value\":[1]}\nhello\n{\"id\":7}\n\n{\"id\":2}\r\n{\"id\":1,\"error\":\"no\"}\r\n";
    read_all(said.as_bytes(), &waiting);
    end(&waiting);
    assert!(locked(&waiting).is_none());
    let said = |value, error: Option<&str>| Said {
        value,
        error: error.map(Into::into),
    };
    assert_eq!(take.recv().unwrap(), (2, Some(said(json!([1]), None))));
    assert_eq!(
        take.recv().unwrap(),
        (1, Some(said(Value::Null, Some("no"))))
    );
    assert_eq!(take.recv().unwrap(), (3, None));
}

#[test]
fn only_the_place_of_a_panic_is_kept() {
    let said = "I read secret.txt\nthread 'main' (71) panicked at src/main.rs:4:9:\nno \"secret\"\nnote: run with\n";
    let place = pass_on(said.as_bytes());
    assert_eq!(place.as_deref(), Some("panicked at src/main.rs:4:9"));
    for other in [
        "he panicked at 1:2:",
        "thread 'a' panicked at the sight:",
        "",
    ] {
        assert_eq!(panicked_at(other), None, "{other}");
    }
}

#[test]
fn one_that_is_not_there_is_an_error() {
    let helper = Helper::at("/nowhere/helper".into());
    let (give, take) = channel();
    let question = help("a", &Value::Null, &[]).with_paths(&Files::default());
    helper.ask(question.unwrap(), move |said| give.send(said).unwrap());
    let error = take.recv().unwrap().unwrap_err().to_string();
    assert!(error.contains("does not open"), "{error}");
}

/// Answers each line with the same number, and ends after the second one.
#[cfg(unix)]
#[test]
fn it_stays_and_begins_again_once_it_has_ended() {
    use std::os::unix::fs::PermissionsExt as _;
    let path = env::temp_dir().join(format!("okeru-helper-{}", process::id()));
    fs::write(
        &path,
        "#!/bin/sh\nread -r a; echo '{\"id\":1,\"value\":'$$'}'; read -r a; echo '{\"id\":2,\"value\":'$$'}'; read -r a\n",
    )
    .unwrap();
    fs::set_permissions(&path, Permissions::from_mode(0o755)).unwrap();
    let helper = Helper::at(path.clone());
    let ask = || {
        let (give, take) = channel();
        let question = help("a", &Value::Null, &[]).with_paths(&Files::default());
        helper.ask(question.unwrap(), move |said| give.send(said).unwrap());
        take.recv().unwrap()
    };
    let (first, second) = (ask().unwrap(), ask().unwrap());
    assert_eq!(first, second);
    // It ends in place of the third answer, and whoever waits is told
    assert_eq!(ask().unwrap_err().to_string(), ended().to_string());
    assert_ne!(ask().unwrap(), first);
    fs::remove_file(path).unwrap();
}
