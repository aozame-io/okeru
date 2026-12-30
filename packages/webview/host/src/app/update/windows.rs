//! Where an app is on Windows. The installer does the rest.
use super::{AppId, Path, io, is_open, other};

pub fn may(_: &AppId, beside: &Path) -> io::Result<()> {
    let is_installed = beside.join("uninstall.exe").exists();
    is_installed.then_some(()).ok_or_else(|| {
        other(
            "only an app that was installed with its installer can be replaced by a newer version",
        )
    })
}

pub fn is_quiet(beside: &Path) -> bool {
    is_open(beside)
}
