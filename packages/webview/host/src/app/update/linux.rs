//! The package for Debian, which only an administrator can put in.
use std::fs;
use std::io::Write as _;

use super::{About, AppId, Command, Path, PathBuf, Stdio, io, is_open, other};
use crate::names::EntryName;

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
        program: EntryName,
    }
    let now: Now = serde_json::from_slice(&fs::read(beside.join("okeru.json"))?)?;
    let program = beside.join(now.program.as_ref());
    Command::new(program).stdin(Stdio::null()).spawn().map(drop)
}
