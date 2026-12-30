//! Opens the app when the person logs in: an entry in the place that each system has for it. It is of this person only.
use std::error::Error;
use std::path::PathBuf;

use crate::app::launch::HIDDEN;
#[cfg(windows)]
use crate::app::store;
use crate::names::{AppId, AppName};

type Outcome<T> = Result<T, Box<dyn Error>>;

#[cfg(not(windows))]
fn place(id: &AppId) -> Outcome<PathBuf> {
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or("there is no home")?;
    if cfg!(target_os = "macos") {
        return Ok(home.join(format!("Library/LaunchAgents/{}.plist", id.as_str())));
    }
    let settings = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from);
    let settings = settings.unwrap_or_else(|| home.join(".config"));
    Ok(settings.join(format!("autostart/{}.desktop", id.as_str())))
}

/// For the entry of a Mac, which is XML.
#[cfg(target_os = "macos")]
fn entry(id: &str, _: &str, program: &str, hidden: bool) -> String {
    let safe = |text: &str| {
        text.replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
    };
    let hidden = if hidden {
        format!("<string>{HIDDEN}</string>")
    } else {
        String::new()
    };
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>{}</string><key>ProgramArguments</key><array><string>{}</string>{hidden}</array><key>RunAtLoad</key><true/><key>ProcessType</key><string>Interactive</string></dict></plist>
"#,
        safe(id),
        safe(program)
    )
}
/// `TryExec`: nothing is said when the app is gone.
#[cfg(target_os = "linux")]
fn entry(_: &str, name: &str, program: &str, hidden: bool) -> String {
    let in_line = |text: &str| text.replace('\\', "\\\\").replace(['\n', '\r'], " ");
    // Within quotes these four have a meaning, and `%` has one everywhere
    let mut quoted = String::new();
    for letter in program.chars() {
        if matches!(letter, '"' | '`' | '$' | '\\') {
            quoted.push('\\');
        }
        quoted.push(letter);
    }
    let quoted = in_line(&quoted).replace('%', "%%");
    let hidden = if hidden {
        format!(" {HIDDEN}")
    } else {
        String::new()
    };
    format!(
        "[Desktop Entry]\nType=Application\nName={}\nTryExec={}\nExec=\"{quoted}\"{hidden}\n",
        in_line(name),
        in_line(program)
    )
}

#[cfg(not(windows))]
pub fn is_set(id: &AppId) -> bool {
    place(id).is_ok_and(|place| place.exists())
}
#[cfg(not(windows))]
pub fn set(id: &AppId, name: &AppName, wanted: bool, hidden: bool) -> Outcome<()> {
    let place = place(id)?;
    if !wanted {
        return match std::fs::remove_file(place) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error.into()),
            _ => Ok(()),
        };
    }
    if let Some(folder) = place.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let program = std::env::current_exe()?;
    let program = program.to_str().ok_or("the program has no name in text")?;
    std::fs::write(place, entry(id.as_str(), name.as_ref(), program, hidden))?;
    Ok(())
}

#[cfg(windows)]
const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(windows)]
pub fn is_set(id: &AppId) -> bool {
    if store::is_from() {
        return store::opens_at_login();
    }
    let run = windows_registry::CURRENT_USER.open(RUN);
    run.is_ok_and(|run| run.get_string(id.as_str()).is_ok())
}
#[cfg(windows)]
pub fn set(id: &AppId, _: &AppName, wanted: bool, hidden: bool) -> Outcome<()> {
    if store::is_from() {
        let kept = crate::window::system::kept_in(id)?;
        return Ok(store::set_opens_at_login(wanted, hidden, &kept)?);
    }
    let run = windows_registry::CURRENT_USER.create(RUN)?;
    if wanted {
        let program: PathBuf = std::env::current_exe()?;
        let hidden = if hidden { HIDDEN } else { "" };
        let command = format!("\"{}\" {hidden}", program.display());
        run.set_string(id.as_str(), command.trim_end())?;
    } else if is_set(id) {
        run.remove_value(id.as_str())?;
    }
    Ok(())
}

#[cfg(test)]
#[cfg(target_os = "linux")]
mod tests {
    use super::entry;

    #[test]
    fn nothing_in_a_path_is_read_as_something_else() {
        let entry = entry("a.b", "A\nExec=bad", "/a b/$c/100%", true);
        assert!(entry.contains("Name=A Exec=bad\n"));
        assert!(entry.contains("Exec=\"/a b/\\\\$c/100%%\" --hidden\n"));
        assert_eq!(entry.lines().count(), 5);
    }
}
