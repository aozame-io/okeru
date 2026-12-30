use std::env;
use std::ffi::{CString, c_char, c_int, c_uint};
use std::os::unix::ffi::OsStrExt as _;
use std::os::unix::fs::MetadataExt as _;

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
    let own = env::var_os("HOME").and_then(|home| fs::metadata(home).ok());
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
