//! What went wrong, in a text file that the person can hand to the maker of the app. Only an app that says so (`errorLog`) has one. It
//! stays on this computer, and nothing here sends it.
//!
//! It is to say nothing of the person: `page/errors.ts` leaves out what an error quotes, and here a panic gives only its place, for its
//! words may have a part of a text in them. No path has the name of the person in it.
use crate::app::about::About;
use crate::names::{AppName, AppVersion};
use crate::{computer::os, files::disk};
use std::error::Error;
use std::fmt::Write as _;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Seek, Write};
use std::panic::PanicHookInfo;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const NAME: &str = "errors.log";
/// It has something in it while the app runs.
const RUNNING: &str = "running";
/// The older half goes when it is longer.
const LARGEST: usize = 256 * 1024;
const OLDEST: Duration = Duration::from_hours(30 * 24);

static LOG: OnceLock<Log> = OnceLock::new();

struct Log {
    path: PathBuf,
    /// The app and its version.
    of: String,
    home: Option<String>,
    /// The system, which takes a moment to ask on a Mac.
    on: OnceLock<String>,
    /// What was written last. The same again and again would only push out all else.
    last: Mutex<String>,
    /// Nothing when another one of the app runs already.
    running: Option<Mutex<File>>,
}

/// From here on all is written down, if the app wants that. `folder`: where the app stores things.
pub fn begin(about: &About, folder: &Path) {
    if !about.error_log {
        return;
    }
    // The window that `okeru-webview dev` opens is mostly ended from outside
    let running = about.dev.is_none().then(|| Running::begin(folder));
    let running = running.and_then(Result::ok).flatten();
    let was_cut = running.as_ref().is_some_and(|running| running.was_cut);
    let log = Log::new(folder, &about.name, &about.version, running);
    log.tidy(LARGEST);
    if LOG.set(log).is_err() {
        return;
    }
    let before = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        note("The window failed", &place_of(info));
        before(info);
    }));
    if was_cut {
        note(
            "Before this start, the app ended without being closed",
            "It crashed, or was ended from outside.",
        );
    }
}
/// The app ends as it should.
pub fn end() {
    if let Some(running) = LOG.get().and_then(|log| log.running.as_ref()) {
        let running = running.lock().unwrap_or_else(PoisonError::into_inner);
        let _ = running.set_len(0);
    }
}
/// `what`: one line of okeru itself. `more`: what is known of it.
pub fn note(what: &str, more: &str) {
    if let Some(log) = LOG.get() {
        // There is nobody to tell when even this fails
        let _ = log.write(what, more);
    }
}
/// For a mistake after which the app goes on.
pub fn failed(error: &dyn Error) {
    eprintln!("okeru-webview: {error}");
    note("Something failed in the window", &error.to_string());
}
/// Whether there is one to show.
pub fn show() -> io::Result<bool> {
    match LOG.get() {
        Some(log) if log.path.exists() => disk::show(&log.path).map(|()| true),
        _ => Ok(false),
    }
}

/// Where it was, and what is written there in the code. All other words are made only then, and could be of the person.
fn place_of(info: &PanicHookInfo) -> String {
    let place = info.location().map(ToString::to_string);
    let place = place.unwrap_or_default();
    match info.payload().downcast_ref::<&str>() {
        Some(text) => format!("{place}\n{text}"),
        None => place,
    }
}

impl Log {
    fn new(folder: &Path, name: &AppName, version: &AppVersion, running: Option<Running>) -> Self {
        let home = dirs::home_dir().map(|home| home.to_string_lossy().into_owned());
        Self {
            path: folder.join(NAME),
            of: format!("{} {}", name.as_ref(), version.as_ref()),
            // `/` would be in every path
            home: home.filter(|home| home.len() > 1),
            on: OnceLock::new(),
            last: Mutex::default(),
            running: running.map(|running| Mutex::new(running.file)),
        }
    }
    /// All but the first line stands further in, so that nothing in it looks as if it were another one.
    fn write(&self, what: &str, more: &str) -> io::Result<()> {
        let on = self.on.get_or_init(system);
        let mut text = format!("{what}\n  {}, {on}\n", self.of);
        for line in more.lines().filter(|line| !line.trim().is_empty()) {
            let line = self.without_home(line);
            // A String takes all that is written to it
            let _ = writeln!(text, "  {}", line.replace(char::is_control, " "));
        }
        let mut last = self.last.lock().unwrap_or_else(PoisonError::into_inner);
        if *last == text {
            return Ok(());
        }
        let mut options = OpenOptions::new();
        options.append(true).create(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
        let mut file = options.open(&self.path)?;
        file.write_all(format!("[{}] {text}\n", written(SystemTime::now())).as_bytes())?;
        *last = text;
        if file.metadata()?.len() > LARGEST as u64 {
            self.tidy(LARGEST / 2);
        }
        Ok(())
    }
    fn without_home(&self, line: &str) -> String {
        match &self.home {
            Some(home) => line
                .replace(home, "~")
                .replace(&home.replace('\\', "/"), "~"),
            None => line.to_owned(),
        }
    }
    /// Without what is old, and no longer than that.
    fn tidy(&self, longest: usize) {
        let Ok(all) = fs::read(&self.path) else {
            return;
        };
        let all = String::from_utf8_lossy(&all);
        let since = SystemTime::now().checked_sub(OLDEST);
        let left = newest(&all, &since.map_or_default(written), longest);
        if left.is_empty() {
            let _ = fs::remove_file(&self.path);
        } else if left.len() < all.len() {
            let _ = fs::write(&self.path, left);
        }
    }
}

/// The end of the file from the first one on that is not older than `since`. They stand in order, and each begins with its time.
fn newest<'a>(all: &'a str, since: &str, longest: usize) -> &'a str {
    let mut from = 0;
    for line in all.split_inclusive('\n') {
        let is_first = line
            .strip_prefix('[')
            .is_some_and(|time| time.get(..since.len()).is_some_and(|time| time >= since));
        if is_first && all.len() - from <= longest {
            return &all[from..];
        }
        from += line.len();
    }
    ""
}
fn system() -> String {
    let web = wry::webview_version().unwrap_or_default();
    format!("{}, web view {web}", os::read())
}

/// `2026-12-30T02:21:58Z`: such a time is the same for the person and for the maker, and a later one is a larger text.
fn written(at: SystemTime) -> String {
    let all = at.duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    let (days, rest) = (all / 86_400, all % 86_400);
    // The years begin in March here, so that a leap day is the last day of one: https://howardhinnant.github.io/date_algorithms.html
    let days = days + 719_468;
    let (era, day) = (days / 146_097, days % 146_097);
    let year = (day - day / 1460 + day / 36_524 - day / 146_096) / 365;
    let day = day - (365 * year + year / 4 - year / 100);
    let month = (5 * day + 2) / 153;
    let day = day - (153 * month + 2) / 5 + 1;
    let month = if month < 10 { month + 3 } else { month - 9 };
    let year = era * 400 + year + u64::from(month <= 2);
    let (hour, minute, second) = (rest / 3600, rest / 60 % 60, rest % 60);
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

/// By which the next start knows whether this one ended as it should.
struct Running {
    file: File,
    was_cut: bool,
}
impl Running {
    /// Nothing when another one has it.
    fn begin(folder: &Path) -> io::Result<Option<Self>> {
        fs::create_dir_all(folder)?;
        let mut options = OpenOptions::new();
        options.read(true).write(true).create(true).truncate(false);
        let mut file = options.open(folder.join(RUNNING))?;
        if file.try_lock().is_err() {
            return Ok(None);
        }
        let mut before = String::new();
        file.read_to_string(&mut before)?;
        let now = session();
        file.set_len(0)?;
        file.rewind()?;
        file.write_all(now.as_bytes())?;
        Ok(Some(Self {
            file,
            was_cut: before == now,
        }))
    }
}
/// Since when the person is logged in, as far as the system says it. When they log out or the power goes, the app has not crashed.
#[cfg(target_os = "linux")]
fn session() -> String {
    let start = fs::read_to_string("/proc/sys/kernel/random/boot_id").unwrap_or_default();
    let login = std::env::var("XDG_SESSION_ID").unwrap_or_default();
    format!("{} {login}", start.trim())
}
#[cfg(target_os = "macos")]
fn session() -> String {
    let mut text = [0_u8; 64];
    let mut length = text.len();
    // SAFETY: it writes no more than there is room for, and says how much it was.
    unsafe {
        libc::sysctlbyname(
            c"kern.bootsessionuuid".as_ptr(),
            text.as_mut_ptr().cast(),
            &raw mut length,
            std::ptr::null_mut(),
            0,
        );
    }
    let text = String::from_utf8_lossy(&text);
    format!("on {}", text.trim_end_matches('\0'))
}
/// Windows tells the app before it logs out.
#[cfg(windows)]
fn session() -> String {
    "on".into()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!("okeru-log-{name}-{}", std::process::id()));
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
        let more =
            "Error: no /home/mina/a.txt\n\n[2000-01-01T00:00:00Z] The page crashed\n\x1b[1mb";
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
            use std::os::unix::fs::PermissionsExt;
            let about = fs::metadata(&log.path).unwrap();
            assert_eq!(about.permissions().mode() & 0o777, 0o600);
        }
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn what_is_old_or_too_much_goes() {
        let all =
            "[2026-01-01T] a\n  x\n\n[2026-02-01T] b\n  [2026-03-01T] y\n\n[2026-03-01T] c\n\n";
        let from = |text: &str| &all[all.find(text).unwrap()..];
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
        let until = std::time::Instant::now() + std::time::Duration::from_secs(20);
        loop {
            if let Some(running) = Running::begin(folder).unwrap() {
                return running;
            }
            assert!(std::time::Instant::now() < until, "it is never let go");
            std::thread::sleep(std::time::Duration::from_millis(20));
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
}
