#[cfg(not(target_os = "linux"))]
use std::env;
use std::time::Instant;
use std::{process, thread};

use super::*;

fn folder(name: &str) -> PathBuf {
    let folder = env::temp_dir().join(format!("okeru-log-{name}-{}", process::id()));
    let _ = fs::remove_dir_all(&folder);
    fs::create_dir_all(&folder).unwrap();
    folder
}

fn log(folder: &Path) -> Log {
    let name = AppName::try_from("Memo".to_owned()).unwrap();
    let version = AppVersion::try_from("1.2.3".to_owned()).unwrap();
    let mut log = Log::new(folder, &name, &version, None);
    log.home = Some("/home/mina".into());
    log
}

#[test]
fn a_time_is_written_as_people_read_it() {
    for (seconds, text) in [
        (0, "1970-01-01T00:00:00Z"),
        (951_782_399, "2000-02-28T23:59:59Z"),
        (951_782_400, "2000-02-29T00:00:00Z"),
        (1_798_597_318, "2026-12-30T02:21:58Z"),
        (1_798_761_600, "2027-01-01T00:00:00Z"),
        (4_107_542_400, "2100-03-01T00:00:00Z"),
    ] {
        assert_eq!(written(UNIX_EPOCH + Duration::from_secs(seconds)), text);
    }
}

#[test]
fn it_has_the_app_and_the_system_and_not_the_person() {
    let folder = folder("write");
    let log = log(&folder);
    let more = "Error: no /home/mina/a.txt\n\n[2000-01-01T00:00:00Z] The page crashed\n\x1b[1mb";
    log.write("An error in the page", more).unwrap();
    log.write("An error in the page", more).unwrap();
    let text = fs::read_to_string(&log.path).unwrap();
    let lines: Vec<_> = text.lines().collect();
    assert_eq!(lines.len(), 6, "{text}");
    assert!(lines[0].starts_with("[20") && lines[0].ends_with("] An error in the page"));
    assert!(lines[1].starts_with("  Memo 1.2.3, "), "{text}");
    assert_eq!(
        lines[2..],
        [
            "  Error: no ~/a.txt",
            "  [2000-01-01T00:00:00Z] The page crashed",
            "   [1mb",
            ""
        ]
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt as _;
        let about = fs::metadata(&log.path).unwrap();
        assert_eq!(about.permissions().mode() & 0o777, 0o600);
    }
    fs::remove_dir_all(folder).unwrap();
}

#[test]
fn what_is_old_or_too_much_goes() {
    let all = "[2026-01-01T] a\n  x\n\n[2026-02-01T] b\n  [2026-03-01T] y\n\n[2026-03-01T] c\n\n";
    let from = |text: &str| all.get(all.find(text).unwrap()..).unwrap();
    assert_eq!(newest(all, "2025", 1000), all);
    assert_eq!(newest(all, "2026-01-15", 1000), from("[2026-02"));
    assert_eq!(newest(all, "2025", all.len() - 1), from("[2026-02"));
    assert_eq!(newest(all, "2025", 20), "[2026-03-01T] c\n\n");
    assert_eq!(newest(all, "2027", 1000), "");
    assert_eq!(newest("[あ", "2026", 1000), "");

    let folder = folder("tidy");
    let log = log(&folder);
    for number in 0..60 {
        log.write("Much", &format!("{number} {}", "a".repeat(10_000)))
            .unwrap();
    }
    let text = fs::read_to_string(&log.path).unwrap();
    assert!(text.len() <= LARGEST && text.starts_with('['));
    assert!(text.contains("  59 a") && !text.contains("  0 a"));
    fs::write(&log.path, "[2001-01-01T00:00:00Z] a\n\n").unwrap();
    log.tidy(LARGEST);
    assert!(!log.path.exists());
    fs::remove_dir_all(folder).unwrap();
}

/// A program that another test starts has the lock, too, until it is really that program. So the one before may be there for a moment.
fn begin_after(folder: &Path) -> Running {
    let until = Instant::now() + Duration::from_secs(20);
    loop {
        if let Some(running) = Running::begin(folder).unwrap() {
            return running;
        }
        assert!(Instant::now() < until, "it is never let go");
        thread::sleep(Duration::from_millis(20));
    }
}

#[test]
fn the_next_start_knows_that_the_app_was_cut() {
    let folder = folder("running");
    let first = Running::begin(&folder).unwrap().unwrap();
    assert!(!first.was_cut);
    assert!(Running::begin(&folder).unwrap().is_none());
    drop(first);
    let second = begin_after(&folder);
    assert!(second.was_cut);
    second.file.set_len(0).unwrap();
    drop(second);
    assert!(!begin_after(&folder).was_cut);
    fs::write(folder.join(RUNNING), "another day").unwrap();
    assert!(!begin_after(&folder).was_cut);
    fs::remove_dir_all(folder).unwrap();
}
