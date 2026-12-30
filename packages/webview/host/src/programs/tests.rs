#[cfg(unix)]
mod ending;

use std::env;
use std::sync::mpsc::channel;

use serde_json::{Value, json};

use super::*;
use crate::app::allowed::What;

fn start(mut what: Value) -> Start {
    let usual = json!({ "page": "a", "args": [], "env": {} });
    for (name, value) in usual.as_object().unwrap() {
        what.as_object_mut()
            .unwrap()
            .entry(name)
            .or_insert(value.clone());
    }
    serde_json::from_value(what).unwrap()
}

fn commands() -> Vec<Vec<Argument>> {
    serde_json::from_value(json!([
        ["git", "log", "-n", "*"],
        ["git", "status"],
        ["file", "<file>"]
    ]))
    .unwrap()
}

fn anything<T>(task: impl FnOnce(&May<'_>) -> T) -> T {
    task(&May {
        allowed: &Allowed::new(vec![What::AnyCommand]),
        commands: &[],
        files: &Files::default(),
        disk: None,
    })
}

fn is_refused(what: Value) -> bool {
    let files = Files::default();
    files.give(&env::temp_dir());
    let may = May {
        allowed: &Allowed::new(vec![]),
        commands: &commands(),
        files: &files,
        disk: None,
    };
    let ready = start(what).ready(&may);
    ready.is_err_and(|error| error.kind() == ErrorKind::PermissionDenied)
}

#[test]
fn only_the_commands_that_are_written_run() {
    for fine in [
        json!({ "program": "git", "args": ["status"] }),
        json!({ "program": "git", "args": ["log", "-n", "3"] }),
        json!({ "program": "git", "args": ["log", "-n", { "file": 0 }] }),
        json!({ "program": "file", "args": [{ "file": 0 }] }),
    ] {
        assert!(!is_refused(fine.clone()), "{fine}");
    }
    for wrong in [
        json!({ "program": "git" }),
        json!({ "program": "sh", "args": ["status"] }),
        json!({ "program": "/tmp/git", "args": ["status"] }),
        json!({ "program": "git", "args": ["status", "-s"] }),
        json!({ "program": "git", "args": ["log", "-n", "--output=/tmp/a"] }),
        json!({ "program": "git", "args": ["status"], "env": { "PATH": "/tmp" } }),
        json!({ "program": "git", "args": ["status"], "folder": "/tmp" }),
        json!({ "program": "git", "args": ["status"], "folder": { "file": 0 } }),
        json!({ "program": "git", "args": ["status"], "terminal": { "columns": 80, "rows": 24 } }),
        json!({ "program": "file", "args": ["/etc/passwd"] }),
        json!({ "program": "file", "args": ["<file>"] }),
        json!({ "program": "git", "args": ["status"], "shell": "git status" }),
        json!({ "shell": "git status" }),
        json!({ "terminal": { "columns": 80, "rows": 24 } }),
    ] {
        assert!(is_refused(wrong.clone()), "{wrong}");
    }
}

#[test]
fn what_the_page_chooses_is_no_option() {
    let given = |arg: &str| json!({ "program": "git", "args": ["log", "-n", arg] });
    assert!(is_refused(given("-3")));
    assert_eq!(is_refused(given("/s")), cfg!(windows));
}

#[test]
fn a_file_that_was_not_given_is_no_argument() {
    let what = start(json!({ "program": "git", "args": [{ "file": 0 }] }));
    let error = anything(|may| what.ready(may)).err().unwrap();
    assert_eq!(error.kind(), ErrorKind::PermissionDenied);
}

#[test]
fn a_program_is_a_name_or_a_whole_path() {
    for wrong in ["./a", "a/b", "../a"] {
        let ready = anything(|may| start(json!({ "program": wrong })).ready(may));
        assert_eq!(ready.err().unwrap().kind(), ErrorKind::InvalidInput);
    }
}

struct Window(Programs);

impl Window {
    pub(super) fn begin(&self, what: Value) -> io::Result<ProgramNumber> {
        let number = anything(|may| self.0.begin(start(what), may))?;
        Ok(ProgramNumber(number))
    }

    /// Nothing where it says nothing for so long.
    fn part(&self, number: ProgramNumber, which: Which) -> Option<io::Result<Vec<u8>>> {
        let (give, take) = channel();
        self.0.take(number, which, move |part| {
            let _ = give.send(part);
        });
        take.recv_timeout(Duration::from_secs(20)).ok()
    }

    fn next(&self, number: ProgramNumber, which: Which) -> io::Result<Vec<u8>> {
        self.part(number, which).expect("it says nothing")
    }

    fn all(&self, number: ProgramNumber, which: Which) -> String {
        let mut all = vec![];
        loop {
            let part = self.next(number, which).unwrap();
            if part.is_empty() {
                return String::from_utf8(all).unwrap();
            }
            all.extend(part);
        }
    }

    /// Until it has said this.
    fn hears(&self, number: ProgramNumber, wanted: &str) -> String {
        // A letter may come in two parts, so they are put together before they are read
        let mut all = vec![];
        loop {
            let said = String::from_utf8_lossy(&all).into_owned();
            if said.contains(wanted) {
                return said;
            }
            let Some(part) = self.part(number, Which::Output) else {
                panic!("it does not say {wanted:?}, but {said:?}");
            };
            let part = part.unwrap();
            assert!(!part.is_empty(), "it ended after {said:?}");
            all.extend(part);
        }
    }

    fn types(&self, number: ProgramNumber, text: &str) {
        let (give, take) = channel();
        let told = Box::new(move |said| give.send(said).unwrap());
        self.0.write(number, text.into(), told);
        take.recv().unwrap().unwrap();
    }
}

impl Drop for Window {
    fn drop(&mut self) {
        self.0.close();
    }
}

fn window() -> Window {
    Window(Programs::default())
}

#[test]
fn output_errors_and_the_code_come_apart() {
    let window = window();
    let line = "echo 牛乳&& echo wrong>&2&& exit 3";
    let number = window.begin(json!({ "shell": line })).unwrap();
    assert_eq!(window.all(number, Which::Output).trim(), "牛乳");
    assert_eq!(window.all(number, Which::Errors).trim(), "wrong");
    assert_eq!(window.all(number, Which::End), "3");
}

#[test]
fn a_program_that_is_not_there_is_an_error_with_its_name() {
    let error = window().begin(json!({ "program": "okeru-none" })).err();
    let error = error.unwrap();
    assert_eq!(error.kind(), ErrorKind::NotFound);
    assert!(error.to_string().contains("okeru-none"), "{error}");
}

#[test]
fn another_page_stops_what_the_one_before_began() {
    let window = window();
    let shell = if cfg!(windows) { "cmd" } else { "sh" };
    let number = window.begin(json!({ "program": shell })).unwrap();
    window.begin(json!({ "program": shell })).unwrap();
    window.0.turn_to(&"b".to_owned().try_into().unwrap());
    let gone = window.next(number, Which::Output).unwrap_err();
    assert_eq!(gone.kind(), ErrorKind::NotFound);
    window.begin(json!({ "program": shell })).unwrap_err();
    window
        .begin(json!({ "page": "b", "program": shell }))
        .unwrap();
}

#[cfg(unix)]
#[test]
fn input_goes_in_until_it_is_finished() {
    let window = window();
    let number = window.begin(json!({ "program": "cat" })).unwrap();
    window.types(number, "あ");
    assert_eq!(window.next(number, Which::Output).unwrap(), "あ".as_bytes());
    window.types(number, "い");
    window.0.finish(number).unwrap();
    assert_eq!(window.all(number, Which::Output), "い");
    assert_eq!(window.all(number, Which::End), "0");
}

#[test]
fn a_terminal_has_a_shell_and_a_size() {
    let window = window();
    let mut what = json!({ "terminal": { "columns": 91, "rows": 33 } });
    if cfg!(unix) {
        what["program"] = json!("/bin/sh");
    }
    let number = window.begin(what).unwrap();
    let ask = if cfg!(windows) {
        "mode con\r"
    } else {
        "stty size\r"
    };
    window.types(number, ask);
    window.hears(number, if cfg!(windows) { "91" } else { "33 91" });
    let size = json!({ "columns": 72, "rows": 20 });
    window
        .0
        .resize(number, serde_json::from_value(size).unwrap())
        .unwrap();
    window.types(number, ask);
    window.hears(number, if cfg!(windows) { "72" } else { "20 72" });
    window.types(number, "echo 牛乳\r");
    window.hears(number, "牛乳");
    window.types(number, "exit 4\r");
    window.all(number, Which::Output);
    assert_eq!(window.all(number, Which::End), "4");
    window.next(number, Which::Errors).unwrap_err();
}

#[cfg(unix)]
#[test]
fn a_key_stops_what_runs_in_a_terminal() {
    // As in an app that a script has begun with `&`
    // SAFETY: it takes two numbers. No other test here is told to end by it.
    unsafe { libc::signal(libc::SIGINT, libc::SIG_IGN) };
    let window = window();
    let terminal = json!({ "columns": 80, "rows": 24 });
    let number = window.begin(json!({ "program": "/bin/sh", "terminal": terminal }));
    let number = number.unwrap();
    // It says so itself, for a key that comes while the shell is still beginning it can get lost there
    window.types(number, "sh -c 'echo a$((1+1)); exec sleep 60'\r");
    window.hears(number, "a2");
    window.types(number, "\u{3}");
    window.types(number, "echo b$((1+1))\r");
    window.hears(number, "b2");
}
