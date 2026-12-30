//! What the system itself does with files: the bin, and the window that shows a folder.
#[cfg(windows)]
use std::fs;
use std::path::Path;
use std::process::Command;
use std::{io, thread};

#[cfg(target_os = "linux")]
use gtk::gio::{Cancellable, File};
#[cfg(target_os = "linux")]
use gtk::glib;

/// Into the bin of the person, from where it can be taken back.
#[cfg(target_os = "linux")]
pub fn throw_away(path: &Path) -> io::Result<()> {
    use gtk::gio::prelude::FileExt as _;
    let file = File::for_path(path);
    file.trash(Cancellable::NONE).map_err(io::Error::other)
}

#[cfg(target_os = "macos")]
pub fn throw_away(path: &Path) -> io::Result<()> {
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    let path = path.to_str().ok_or(io::ErrorKind::InvalidInput)?;
    let address = NSURL::fileURLWithPath(&NSString::from_str(path));
    let files = NSFileManager::defaultManager();
    files
        .trashItemAtURL_resultingItemURL_error(&address, None)
        .map_err(|error| io::Error::other(error.localizedDescription().to_string()))
}

/// Where there is no bin, or the file is too large for it, Windows asks the person whether it is to be gone for good.
#[cfg(windows)]
pub fn throw_away(path: &Path) -> io::Result<()> {
    use windows_sys::Win32::UI::Shell::{
        FO_DELETE, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT,
        FOF_WANTNUKEWARNING, SHFILEOPSTRUCTW, SHFileOperationW,
    };
    // It would take a name that is not there for a pattern
    fs::symlink_metadata(path)?;
    // It takes several, and ends with one that is empty
    let from: Vec<u16> = super::reach::written(path)
        .encode_utf16()
        .chain([0, 0])
        .collect();
    let flags =
        FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT | FOF_WANTNUKEWARNING;
    let mut asked = SHFILEOPSTRUCTW {
        wFunc: FO_DELETE,
        pFrom: from.as_ptr(),
        fFlags: u16::try_from(flags).unwrap_or_default(),
        ..Default::default()
    };
    // SAFETY: the text goes on for as long as this does, and all else that it can have is left out.
    let said = unsafe { SHFileOperationW(&raw mut asked) };
    if said == 0 && asked.fAnyOperationsAborted == 0 {
        return Ok(());
    }
    // It gives numbers of its own, which say nothing to anyone
    Err(io::Error::other(format!(
        "Windows did not put it into the bin ({said:#x})"
    )))
}

/// Opens the folder that it is in, with it marked.
#[cfg(target_os = "macos")]
pub fn show(path: &Path) -> io::Result<()> {
    let mut command = Command::new("open");
    begin(command.arg("-R").arg(path))
}

#[cfg(windows)]
pub fn show(path: &Path) -> io::Result<()> {
    use std::os::windows::process::CommandExt as _;
    let mut command = Command::new("explorer");
    // It reads what it is told in its own way. No name can have a `"` in it
    begin(command.raw_arg(format!("/select,\"{}\"", super::reach::written(path))))
}

#[cfg(target_os = "linux")]
pub fn show(path: &Path) -> io::Result<()> {
    use gtk::gio;
    use gtk::gio::prelude::FileExt as _;
    use gtk::glib::prelude::ToVariant as _;
    let address = File::for_path(path).uri().to_string();
    let ask = || -> Result<(), glib::Error> {
        let desktop = gio::bus_get_sync(gio::BusType::Session, Cancellable::NONE)?;
        desktop.call_sync(
            Some("org.freedesktop.FileManager1"),
            "/org/freedesktop/FileManager1",
            "org.freedesktop.FileManager1",
            "ShowItems",
            Some(&(vec![address], "").to_variant()),
            None,
            gio::DBusCallFlags::NONE,
            10_000,
            Cancellable::NONE,
        )?;
        Ok(())
    };
    // Without such a file manager, the folder alone
    ask().or_else(|_| {
        let mut command = Command::new("xdg-open");
        begin(command.arg(path.parent().unwrap_or(path)))
    })
}

pub(super) fn begin(command: &mut Command) -> io::Result<()> {
    use std::process::Stdio;
    let mut child = command.stdin(Stdio::null()).stdout(Stdio::null()).spawn()?;
    thread::spawn(move || child.wait());
    Ok(())
}
