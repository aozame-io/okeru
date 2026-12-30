//! A newer version of the app. Its maker has signed it with a key that nobody else has (`src/update/sign.ts`), and nothing is put in that
//! this key does not fit: not from the server, not from the network, and not what lies on this computer. There is no way around it.
use std::cmp::Ordering;
use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use semver::Version;
use serde::{Deserialize, Serialize};

use crate::app::about::About;
use crate::names::{AppId, AppVersion, PublicKey, Signature, UpdateFile, UpdateFolder};

/// What the app says of its newer versions.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    from: UpdateFolder,
    public_key: PublicKey,
    /// The file there that tells of the newest one for this kind of computer.
    file: UpdateFile,
}

/// That file. `signed` is the text that was signed, letter by letter.
#[derive(Deserialize)]
struct Told {
    signed: String,
    signature: Signature,
}
/// What is in `signed`. All of it is held against this app: a server could give out one for another app, for another computer, or an
/// old one with a mistake that everybody knows by now.
#[derive(Deserialize)]
struct Release {
    id: AppId,
    /// The name of the file that tells of it.
    r#for: UpdateFile,
    version: AppVersion,
    file: UpdateFile,
    size: u64,
    /// Of the file.
    signature: Signature,
}
/// For the page.
#[derive(Clone, Serialize)]
pub struct Newer {
    version: String,
    /// It was to be put in a short while ago, and yet the app is still the old one.
    tried: bool,
}

const MOST_TOLD: u64 = 64 * 1024;
/// In the folder with what is newer.
const TOLD: &str = "update.json";
const TRIED: &str = "tried";
/// The app does not end by itself again and again for a version that cannot be put in.
const REST: Duration = Duration::from_hours(24);

fn other(why: impl Into<String>) -> io::Error {
    io::Error::other(why.into())
}
fn bytes<const COUNT: usize>(hex: &str) -> io::Result<[u8; COUNT]> {
    let mut all = [0; COUNT];
    for (at, byte) in all.iter_mut().enumerate() {
        let two = hex
            .get(at * 2..at * 2 + 2)
            .ok_or(io::ErrorKind::InvalidData)?;
        *byte = u8::from_str_radix(two, 16).map_err(other_of)?;
    }
    Ok(all)
}
fn other_of(error: impl std::error::Error) -> io::Error {
    other(error.to_string())
}
/// Whether the maker of the app has signed exactly this.
fn check(key: &PublicKey, signature: &Signature, mut from: impl Read) -> io::Result<()> {
    let wrong = |_| other("the newer version is not signed with the key of this app");
    let key = ed25519_compact::PublicKey::new(bytes(key.as_ref())?);
    let signature = ed25519_compact::Signature::new(bytes(signature.as_ref())?);
    let mut state = key.verify_incremental(&signature).map_err(wrong)?;
    let mut part = vec![0; 1 << 16];
    loop {
        match from.read(&mut part)? {
            0 => return state.verify().map_err(wrong),
            count => state.absorb(part.get(..count).unwrap_or_default()),
        }
    }
}
fn is_newer(than: &str, version: &str) -> io::Result<bool> {
    let read = |text: &str| Version::parse(text).map_err(other_of);
    Ok(read(version)?.cmp_precedence(&read(than)?) == Ordering::Greater)
}
/// What the text of that file says, or why it is not for this app.
fn release_in(text: &[u8], source: &Source, id: &AppId) -> io::Result<Release> {
    let told: Told = serde_json::from_slice(text)?;
    check(&source.public_key, &told.signature, told.signed.as_bytes())?;
    let release: Release = serde_json::from_str(&told.signed)?;
    if release.id != *id || release.r#for != source.file {
        return Err(other("the newer version is one of another app"));
    }
    Ok(release)
}
fn check_file(path: &Path, release: &Release, source: &Source) -> io::Result<()> {
    check_opened(&File::open(path)?, release, source)
}
fn check_opened(file: &File, release: &Release, source: &Source) -> io::Result<()> {
    if file.metadata()?.len() != release.size {
        return Err(other("the newer version has not come as a whole"));
    }
    check(&source.public_key, &release.signature, file)
}

/// Every system has this program, or the package for Linux asks for it. A part of our own would make each window much larger, also of the
/// apps that never look for a newer version. `into`: a file, or else it gives what came.
fn fetch(address: &str, into: Option<&Path>, most: u64) -> io::Result<Vec<u8>> {
    let program = if cfg!(windows) {
        let system = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        PathBuf::from(system).join("System32\\curl.exe")
    } else {
        "/usr/bin/curl".into()
    };
    let mut command = Command::new(program);
    // What a person has set for the program is not for the app, and only counts when this does not come first
    command.args(["-q", "--silent", "--show-error", "--fail", "--globoff"]);
    command.args(["--proto", "=https", "--proto-redir", "=https"]);
    command.args(["--location", "--max-redirs", "5", "--connect-timeout", "30"]);
    // One that stands still for a minute does not come any more
    command.args(["--speed-limit", "1", "--speed-time", "60"]);
    command.args(["--max-filesize", &most.to_string(), "--url", address]);
    if let Some(path) = into {
        command.arg("--output").arg(path);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
        // As the browsers do it, when the server that knows of certificates taken back cannot be reached
        command.arg("--ssl-revoke-best-effort");
    }
    command.stdin(Stdio::null());
    let said = command.output()?;
    if !said.status.success() {
        let why = String::from_utf8_lossy(&said.stderr);
        return Err(other(format!("{address}: {}", why.trim())));
    }
    Ok(said.stdout)
}

/// Whether this person can write there without asking anybody.
fn is_open(folder: &Path) -> bool {
    let probe = folder.join(format!(".okeru-{}", std::process::id()));
    let made = fs::create_dir(&probe).is_ok();
    made && fs::remove_dir(&probe).is_ok()
}

struct Found {
    newer: Newer,
    #[cfg(windows)]
    path: PathBuf,
    #[cfg(windows)]
    release: Release,
}
/// The one of an app that says where its newer versions are.
pub struct Updates {
    about: Arc<About>,
    source: Source,
    beside: PathBuf,
    /// Where the newer version waits. What the person has made is in the folder above it.
    folder: PathBuf,
    found: Mutex<Option<Found>>,
    looking: Mutex<()>,
}
impl Updates {
    pub fn new(about: &Arc<About>, beside: &Path, folder: &Path) -> Option<Self> {
        Some(Self {
            source: about.update.clone()?,
            about: about.clone(),
            beside: beside.to_owned(),
            folder: folder.join("okeru-update"),
            found: Mutex::default(),
            looking: Mutex::default(),
        })
    }
    fn found(&self) -> MutexGuard<'_, Option<Found>> {
        self.found.lock().unwrap_or_else(PoisonError::into_inner)
    }
    pub fn is_ready(&self) -> bool {
        self.found().is_some()
    }
    /// Gets the newer version onto this computer, when there is one. All windows ask, and only one gets it.
    pub fn look(&self) -> io::Result<Option<Newer>> {
        let _only = self.looking.lock().unwrap_or_else(PoisonError::into_inner);
        place::may(&self.about.id, &self.beside)?;
        let at = |name: &UpdateFile| format!("{}/{}", self.source.from.as_ref(), name.as_ref());
        let text = fetch(&at(&self.source.file), None, MOST_TOLD)?;
        let release = release_in(&text, &self.source, &self.about.id)?;
        let version = release.version.as_ref();
        if !is_newer(self.about.version.as_ref(), version)? {
            let mut found = self.found();
            *found = None;
            let _ = fs::remove_dir_all(&self.folder);
            return Ok(None);
        }
        let known = self.found().as_ref().map(|found| found.newer.clone());
        if let Some(known) = known.filter(|known| known.version == version) {
            return Ok(Some(known));
        }
        let path = self.folder.join(release.file.as_ref());
        fs::create_dir_all(&self.folder)?;
        if check_file(&path, &release, &self.source).is_err() {
            // The app may have been opened twice
            let part = self.folder.join(format!("{}.part", std::process::id()));
            let got = fetch(&at(&release.file), Some(&part), release.size)
                .and_then(|_| check_file(&part, &release, &self.source))
                .and_then(|()| fs::rename(&part, &path));
            if got.is_err() {
                let _ = fs::remove_file(&part);
            }
            got?;
        }
        let newer = Newer {
            version: version.to_owned(),
            tried: self.was_tried(version),
        };
        // Until now, the one that was found before could still be put in
        let mut found = self.found();
        fs::write(self.folder.join(TOLD), &text)?;
        let stay = [
            OsStr::new(release.file.as_ref()),
            TOLD.as_ref(),
            TRIED.as_ref(),
        ];
        for entry in fs::read_dir(&self.folder)?.flatten() {
            if !stay.contains(&entry.file_name().as_os_str()) {
                let _ = fs::remove_file(entry.path());
            }
        }
        *found = Some(Found {
            newer: newer.clone(),
            #[cfg(windows)]
            path,
            #[cfg(windows)]
            release,
        });
        Ok(Some(newer))
    }
    fn was_tried(&self, version: &str) -> bool {
        let path = self.folder.join(TRIED);
        let age = fs::metadata(&path).and_then(|about| about.modified());
        let is_new = age.is_ok_and(|at| at.elapsed().is_ok_and(|age| age < REST));
        is_new && fs::read_to_string(path).is_ok_and(|tried| tried == version)
    }
    /// Begins what puts the newer version in, once this program has ended. `reopens`: the person wants to go on with it. Otherwise it is only
    /// done when the system asks nobody for a password, as whoever closes an app expects no question.
    pub fn install(&self, reopens: bool) -> io::Result<()> {
        let found = self.found();
        let Some(found) = &*found else {
            return Ok(());
        };
        if !reopens && (found.newer.tried || !place::is_quiet(&self.beside)) {
            return Ok(());
        }
        fs::write(self.folder.join(TRIED), &found.newer.version)?;
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            const FILE_SHARE_READ: u32 = 1;
            // It has lain there since it came. While it is held like this, nobody can lay another one there
            let held = File::options()
                .read(true)
                .share_mode(FILE_SHARE_READ)
                .open(&found.path)?;
            check_opened(&held, &found.release, &self.source)?;
            // It waits until the program can be replaced, and opens it again (`src/installer/setup.nsi`)
            let mut setup = Command::new(&found.path);
            setup.args(["/S", "/UPDATE"]);
            if reopens {
                setup.arg("/REOPEN");
            }
            setup.spawn()?;
        }
        #[cfg(not(windows))]
        {
            let mut again = Command::new(std::env::current_exe()?);
            again.arg(FINISH).arg(self.folder.join(TOLD));
            if reopens {
                again.arg(REOPEN);
            }
            #[expect(
                clippy::mem_forget,
                reason = "it reads until this program has ended, and with it all that it holds"
            )]
            std::mem::forget(again.stdin(Stdio::piped()).spawn()?);
        }
        Ok(())
    }
}

#[cfg(not(windows))]
const FINISH: &str = "--okeru-update";
#[cfg(not(windows))]
const REOPEN: &str = "--reopen";
/// The program itself, begun by the one that ends. It replaces the app, which cannot be done while a page still reads its files.
#[cfg(not(windows))]
pub struct Finishing {
    told: PathBuf,
    reopens: bool,
}
#[cfg(not(windows))]
impl Finishing {
    pub fn asked() -> Option<Self> {
        let mut given = std::env::args_os().skip(1);
        given.next().filter(|first| first == FINISH)?;
        Some(Self {
            told: given.next()?.into(),
            reopens: given.next().is_some_and(|last| last == REOPEN),
        })
    }
    pub fn run(self, about: &About, beside: &Path) -> Result<(), Box<dyn std::error::Error>> {
        io::copy(&mut io::stdin(), &mut io::sink())?;
        let done = self.put(about, beside);
        if self.reopens {
            place::open(beside)?;
        }
        Ok(done?)
    }
    /// Anybody can begin a program with these words, so all is looked at again.
    fn put(&self, about: &About, beside: &Path) -> io::Result<()> {
        let source = about.update.as_ref().ok_or(io::ErrorKind::Unsupported)?;
        let release = release_in(&fs::read(&self.told)?, source, &about.id)?;
        if !is_newer(about.version.as_ref(), release.version.as_ref())? {
            return Err(other("this version is not a newer one"));
        }
        let path = self.told.with_file_name(release.file.as_ref());
        // What is checked is what is put in, and not the file, which could be another one a moment later
        let whole = fs::read(path)?;
        check(&source.public_key, &release.signature, whole.as_slice())?;
        place::put(&whole, about, beside)
    }
}

/// Where an app is on Windows. The installer does the rest.
#[cfg(windows)]
mod place {
    use super::{AppId, Path, io, is_open, other};

    pub fn may(_: &AppId, beside: &Path) -> io::Result<()> {
        let is_installed = beside.join("uninstall.exe").exists();
        is_installed.then_some(()).ok_or_else(|| {
            other("only an app that was installed with its installer can be replaced by a newer version")
        })
    }
    pub fn is_quiet(beside: &Path) -> bool {
        is_open(beside)
    }
}

/// The package for Debian, which only an administrator can put in.
#[cfg(target_os = "linux")]
mod place {
    use std::io::Write;

    use super::{About, AppId, Command, Path, PathBuf, Stdio, io, is_open, other};

    const PKEXEC: &str = "/usr/bin/pkexec";
    /// The package comes in from outside, so that nobody else can lay another one there. What it needs besides comes along.
    const PUT: &str = r#"set -e
export PATH=/usr/sbin:/usr/bin:/sbin:/bin DEBIAN_FRONTEND=noninteractive
folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT
cat > "$folder/update.deb"
apt-get -qq -o DPkg::Lock::Timeout=60 install -y --no-remove "$folder/update.deb""#;

    fn home(id: &AppId) -> PathBuf {
        Path::new("/opt").join(id.as_ref().to_lowercase())
    }
    pub fn may(id: &AppId, beside: &Path) -> io::Result<()> {
        if beside != home(id) || !Path::new("/usr/bin/apt-get").exists() {
            return Err(other(
                "only an app that was installed as a package for Debian can be replaced by a newer version",
            ));
        }
        if !is_quiet(beside) && !Path::new(PKEXEC).exists() {
            return Err(other("pkexec is missing, which asks for the password"));
        }
        Ok(())
    }
    pub fn is_quiet(beside: &Path) -> bool {
        is_open(beside)
    }
    pub fn put(package: &[u8], _: &About, beside: &Path) -> io::Result<()> {
        let mut command = if is_quiet(beside) {
            Command::new("/bin/sh")
        } else {
            let mut command = Command::new(PKEXEC);
            command.arg("/bin/sh");
            command
        };
        let mut child = command.args(["-c", PUT]).stdin(Stdio::piped()).spawn()?;
        // Nobody reads it when no password is given. That is told by how it ends
        let given = child.stdin.take().map(|mut into| into.write_all(package));
        if !child.wait()?.success() {
            return Err(other("the package was not installed"));
        }
        given.unwrap_or(Ok(()))
    }
    /// The program may have another name now.
    pub fn open(beside: &Path) -> io::Result<()> {
        #[derive(serde::Deserialize)]
        struct Now {
            program: crate::names::EntryName,
        }
        let now: Now = serde_json::from_slice(&std::fs::read(beside.join("okeru.json"))?)?;
        let program = beside.join(now.program.as_ref());
        Command::new(program).stdin(Stdio::null()).spawn().map(drop)
    }
}

#[cfg(target_os = "macos")]
mod place {
    use std::ffi::{CString, c_char, c_int, c_uint};
    use std::os::unix::ffi::OsStrExt;
    use std::os::unix::fs::MetadataExt;

    use super::{About, AppId, Command, Path, PathBuf, Stdio, fs, io, is_open, other};

    unsafe extern "C" {
        fn renamex_np(from: *const c_char, to: *const c_char, flags: c_uint) -> c_int;
    }
    const RENAME_SWAP: c_uint = 2;

    /// `…/Notes.app` of `…/Notes.app/Contents/Resources`.
    fn bundle(beside: &Path) -> io::Result<&Path> {
        let bundle = beside.parent().and_then(Path::parent);
        bundle
            .filter(|path| path.extension().is_some_and(|ending| ending == "app"))
            .ok_or_else(|| other("the program is not in an app"))
    }
    fn above(bundle: &Path) -> &Path {
        bundle.parent().unwrap_or(bundle)
    }
    pub fn may(_: &AppId, beside: &Path) -> io::Result<()> {
        let bundle = bundle(beside)?;
        let own = std::env::var_os("HOME").and_then(|home| fs::metadata(home).ok());
        let is_own =
            own.is_some_and(|own| fs::metadata(bundle).is_ok_and(|app| app.uid() == own.uid()));
        if is_own && is_open(above(bundle)) {
            return Ok(());
        }
        Err(other(format!(
            "this person may not replace {}. Move the app to the applications, or install the newer version by hand",
            bundle.display()
        )))
    }
    /// What `may` has asked for already.
    pub fn is_quiet(_: &Path) -> bool {
        true
    }
    fn run(program: &str, args: &[&Path], options: &[&str]) -> io::Result<()> {
        let said = Command::new(program).args(options).args(args).output()?;
        if said.status.success() {
            return Ok(());
        }
        let why = String::from_utf8_lossy(&said.stderr);
        Err(other(format!("{program}: {}", why.trim())))
    }
    /// Both are there all the time, so an app is there also when the computer is shut off in between.
    fn swap(one: &Path, another: &Path) -> io::Result<()> {
        let one = CString::new(one.as_os_str().as_bytes())?;
        let another = CString::new(another.as_os_str().as_bytes())?;
        // SAFETY: both are texts that end in a zero, and live until it is done.
        match unsafe { renamex_np(one.as_ptr(), another.as_ptr(), RENAME_SWAP) } {
            0 => Ok(()),
            _ => Err(io::Error::last_os_error()),
        }
    }
    fn app_in(folder: &Path) -> io::Result<PathBuf> {
        let all = fs::read_dir(folder)?.flatten().map(|entry| entry.path());
        let mut apps = all.filter(|path| path.extension().is_some_and(|ending| ending == "app"));
        apps.next()
            .ok_or_else(|| other("there is no app in the newer version"))
    }
    pub fn put(archive: &[u8], about: &About, beside: &Path) -> io::Result<()> {
        let bundle = bundle(beside)?;
        // On the same disk, or it could not be swapped
        let folder = above(bundle).join(format!(".{}.update", about.id.as_ref()));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir(&folder)?;
        let done = (|| {
            let packed = folder.join("app.zip");
            fs::write(&packed, archive)?;
            let into = folder.join("new");
            run("/usr/bin/ditto", &[&packed, &into], &["-x", "-k"])?;
            let newer = app_in(&into)?;
            run(
                "/usr/bin/codesign",
                &[&newer],
                &["--verify", "--deep", "--strict"],
            )?;
            swap(&newer, bundle)
        })();
        let _ = fs::remove_dir_all(&folder);
        done
    }
    pub fn open(beside: &Path) -> io::Result<()> {
        // `-n`: the one that has just ended may still be in the list of those that run
        let mut open = Command::new("/usr/bin/open");
        open.arg("-n").arg(bundle(beside)?).stdin(Stdio::null());
        open.spawn().map(drop)
    }
}

#[cfg(test)]
mod tests {
    use ed25519_compact::{KeyPair, Seed};
    use serde_json::json;

    use super::*;

    fn hex(bytes: &[u8]) -> String {
        let two = |all: String, byte: &u8| format!("{all}{byte:02x}");
        bytes.iter().fold(String::new(), two)
    }
    fn pair(seed: u8) -> KeyPair {
        KeyPair::from_seed(Seed::new([seed; 32]))
    }
    fn signed(pair: &KeyPair, what: &[u8]) -> String {
        hex(pair.sk.sign(what, None).as_ref())
    }
    fn source() -> Source {
        serde_json::from_value(json!({
            "from": "https://example.com/latest",
            "publicKey": hex(pair(1).pk.as_ref()),
            "file": "update-linux-x64.json",
        }))
        .unwrap()
    }
    fn told(by: &KeyPair, id: &str, target: &str) -> Vec<u8> {
        let signed_text = json!({
            "id": id, "for": target, "version": "1.2.4", "file": "a.deb", "size": 3,
            "signature": signed(by, b"new"),
        })
        .to_string();
        let signature = signed(by, signed_text.as_bytes());
        json!({ "signed": signed_text, "signature": signature })
            .to_string()
            .into_bytes()
    }
    fn why(text: &[u8]) -> String {
        let id = AppId::try_from("io.example.app".to_owned()).unwrap();
        let read = release_in(text, &source(), &id);
        read.err().map_or_default(|error| error.to_string())
    }

    #[test]
    fn only_what_the_maker_signed_for_this_app_is_taken() {
        let own = "update-linux-x64.json";
        let good = told(&pair(1), "io.example.app", own);
        assert_eq!(why(&good), "");
        assert!(why(&told(&pair(2), "io.example.app", own)).contains("not signed"));
        assert!(why(&told(&pair(1), "io.example.other", own)).contains("another app"));
        let other = told(&pair(1), "io.example.app", "update-windows.json");
        assert!(why(&other).contains("another app"));
        let changed = String::from_utf8(good).unwrap().replace("1.2.4", "9.9.9");
        assert!(why(changed.as_bytes()).contains("not signed"));
        assert!(!why(b"{}").is_empty() && !why(b"<html>").is_empty());
    }

    #[test]
    fn a_file_is_taken_only_as_it_was_signed() {
        let path = std::env::temp_dir().join(format!("okeru-update-{}", std::process::id()));
        let told: Told =
            serde_json::from_slice(&told(&pair(1), "io.example.app", "update-linux-x64.json"))
                .unwrap();
        let release: Release = serde_json::from_str(&told.signed).unwrap();
        for (inside, is_right) in [("new", true), ("old", false), ("newer", false), ("", false)] {
            fs::write(&path, inside).unwrap();
            assert_eq!(check_file(&path, &release, &source()).is_ok(), is_right);
        }
        fs::remove_file(&path).unwrap();
        assert!(check_file(&path, &release, &source()).is_err());
    }

    #[test]
    fn an_old_version_is_not_a_newer_one() {
        let newer = |than, version| is_newer(than, version).unwrap();
        assert!(newer("1.9.0", "1.10.0") && newer("1.0.0-beta.9", "1.0.0-beta.10"));
        assert!(newer("1.0.0-rc.1", "1.0.0"));
        assert!(!newer("1.2.3", "1.2.3") && !newer("1.2.3", "1.2.2"));
        assert!(!newer("1.0.0", "1.0.0-rc.1") && !newer("1.0.0+1", "1.0.0+2"));
        is_newer("1.2", "1.3").unwrap_err();
    }

    #[test]
    fn newer_versions_come_over_https_and_into_one_folder() {
        for wrong in ["http://example.com", "file:///etc", "https://a b"] {
            assert!(UpdateFolder::try_from(wrong.to_owned()).is_err(), "{wrong}");
        }
        for wrong in ["../a", "a/b", "a\\b", ".a", "-o", "a b", "a?b", ""] {
            assert!(UpdateFile::try_from(wrong.to_owned()).is_err(), "{wrong}");
        }
    }
}
