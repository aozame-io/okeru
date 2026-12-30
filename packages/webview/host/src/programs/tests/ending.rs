//! Whatever a program has begun ends with it.
use std::process::Command;
use std::thread;

use super::*;

fn runs(number: &str) -> bool {
    // One that has ended may stay in the list until its parent looks, and in a container nobody does
    let said = Command::new("ps")
        .args(["-o", "stat=", "-p", number.trim()])
        .output()
        .unwrap();
    let state = String::from_utf8(said.stdout).unwrap();
    !state.trim().is_empty() && !state.contains('Z')
}

#[test]
fn what_a_program_has_begun_is_stopped_with_it() {
    let window = window();
    // One passes over what it is told
    let line =
        "(trap '' TERM; echo $(exec sh -c 'echo $PPID'); while :; do sleep 0.1; done) & wait";
    let number = window.begin(json!({ "shell": line })).unwrap();
    let inner = window.hears(number, "\n");
    assert!(runs(&inner));
    window.0.stop(number).unwrap();
    assert_eq!(window.all(number, Which::End), "null");
    thread::sleep(Duration::from_millis(200));
    assert!(!runs(&inner));
}

/// Each says its number, and none ends by what it is told first.
#[test]
fn nothing_hides_from_the_end() {
    let window = window();
    let stays = "sh -c 'trap \"\" HUP TERM; echo at $$.; while :; do sleep 0.1; done'";
    let terminal = json!({ "columns": 200, "rows": 24 });
    for (shell, line) in [
        ("sh", format!("{stays} &")),
        ("bash", format!("{stays} &")),
        ("sh", stays.to_owned()),
        ("bash", stays.to_owned()),
        ("bash", format!("nohup {stays} | cat")),
    ] {
        let what = json!({ "program": shell, "terminal": terminal });
        let number = window.begin(what).unwrap();
        window.types(number, &format!("{line}\r"));
        ends_all(&window, number, 1);
    }
    // In groups of their own, and one whose parent has ended
    let line = format!("set -m; {stays} & ({stays} & ); wait");
    let number = window.begin(json!({ "shell": line })).unwrap();
    ends_all(&window, number, 2);
}

fn ends_all(window: &Window, number: ProgramNumber, count: usize) {
    let mut said = String::new();
    let found = loop {
        said += &String::from_utf8_lossy(&window.next(number, Which::Output).unwrap());
        let parts = said.split("at ").skip(1);
        let found = parts.filter_map(|part| part.split_once('.').map(|(one, _)| one.to_owned()));
        let found: Vec<_> = found.filter(|one| one.parse::<i32>().is_ok()).collect();
        if found.len() == count {
            break found;
        }
    };
    assert!(found.iter().all(|one| runs(one)), "{found:?}");
    window.0.stop(number).unwrap();
    // It is said to have ended only when all have
    assert_eq!(window.all(number, Which::End), "null");
    assert!(!found.iter().any(|one| runs(one)), "{found:?} {said}");
}

#[test]
fn a_server_that_was_left_behind_does_not_hold_the_page_up() {
    let window = window();
    let line = "sleep 5 & echo $!";
    let number = window.begin(json!({ "shell": line })).unwrap();
    let left = window.all(number, Which::Output);
    assert!(runs(&left));
    // SAFETY: it is the one of this test.
    unsafe { libc::kill(left.trim().parse().unwrap(), libc::SIGKILL) };
}

#[test]
fn closing_a_terminal_ends_what_runs_in_it() {
    let window = window();
    let terminal = json!({ "columns": 80, "rows": 24 });
    let number = window.begin(json!({ "program": "/bin/sh", "terminal": terminal }));
    let number = number.unwrap();
    window.types(number, "sh -c 'echo at $$; sleep 60; :'\r");
    let mut said = window.hears(number, "at ");
    // The terminal shows what was typed, too. All of it may have come at once, and nothing more comes then
    let line = |text: &str| {
        let (first, _) = text.split_once(['\r', '\n'])?;
        first.parse::<i32>().ok().map(|_| first.to_owned())
    };
    let digits = loop {
        if let Some(found) = said.split("at ").find_map(line) {
            break found;
        }
        said += &window.hears(number, "\n");
    };
    assert!(runs(&digits));
    window.0.stop(number).unwrap();
    assert_eq!(window.all(number, Which::End), "null");
    thread::sleep(Duration::from_millis(500));
    assert!(!runs(&digits));
}
