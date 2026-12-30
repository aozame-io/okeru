//! Which system this is. Nothing here tells one person's computer from another of the same kind, so a page may always ask.
use serde::Serialize;

/// `systemInfo()` of `src/inPage.ts`.
#[derive(Debug, Serialize)]
pub struct System {
    /// `macos`, `windows` or `linux`.
    os: &'static str,
    /// Such as `macOS`, `Windows 11 Pro` or `Ubuntu`.
    name: String,
    /// Such as `27.3`, `10.0.26200` or `24.04`. A Linux that is never at a version has none.
    version: String,
    /// Of the computer, also when this program was made for another one and is translated.
    cpu: &'static str,
}
impl std::fmt::Display for System {
    fn fmt(&self, into: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(into, "{} {} {}", self.name, self.version, self.cpu)
    }
}
pub fn read() -> System {
    let (name, version) = called();
    System {
        os: std::env::consts::OS,
        name,
        version,
        cpu: cpu(),
    }
}

/// Asked of the program of the system: macOS tells one that was made with an older Xcode that it is 16 and not 26.
#[cfg(target_os = "macos")]
fn called() -> (String, String) {
    let said = std::process::Command::new("/usr/bin/sw_vers")
        .arg("-productVersion")
        .env_remove("SYSTEM_VERSION_COMPAT")
        .output();
    let version = said.map(|said| String::from_utf8_lossy(&said.stdout).trim().to_owned());
    ("macOS".into(), version.unwrap_or_default())
}
#[cfg(target_os = "macos")]
fn cpu() -> &'static str {
    let mut translated: libc::c_int = 0;
    let mut size = size_of::<libc::c_int>();
    // SAFETY: there is room for the number, and `size` says how much. An Intel does not know the name, and leaves it at 0
    unsafe {
        libc::sysctlbyname(
            c"sysctl.proc_translated".as_ptr(),
            (&raw mut translated).cast(),
            &raw mut size,
            std::ptr::null_mut(),
            0,
        );
    }
    if translated == 1 { "arm64" } else { made_for() }
}

/// The registry has the true ones. The functions of Windows tell a program what it was made for.
#[cfg(windows)]
fn called() -> (String, String) {
    let Ok(key) =
        windows_registry::LOCAL_MACHINE.open(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion")
    else {
        return ("Windows".into(), String::new());
    };
    let number = |name: &str| key.get_u32(name).unwrap_or_default();
    let build = key.get_string("CurrentBuildNumber").unwrap_or_default();
    let version = format!(
        "{}.{}.{build}",
        number("CurrentMajorVersionNumber"),
        number("CurrentMinorVersionNumber")
    );
    let name = key.get_string("ProductName");
    (
        name_of_windows(&name.unwrap_or_else(|_| "Windows".into()), &build),
        version,
    )
}
/// Windows 11 still has the name of Windows 10 there.
#[cfg(any(windows, test))]
fn name_of_windows(name: &str, build: &str) -> String {
    let is_eleven = build.parse().is_ok_and(|build: u32| build >= 22_000);
    if is_eleven {
        name.replace("Windows 10", "Windows 11")
    } else {
        name.into()
    }
}
/// What Windows itself runs on. A program for x64 is told that this is one, also on ARM.
#[cfg(windows)]
fn cpu() -> &'static str {
    let key = windows_registry::LOCAL_MACHINE
        .open(r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment");
    let is_arm = key
        .and_then(|key| key.get_string("PROCESSOR_ARCHITECTURE"))
        .is_ok_and(|name| name.eq_ignore_ascii_case("ARM64"));
    if is_arm { "arm64" } else { made_for() }
}

#[cfg(target_os = "linux")]
fn called() -> (String, String) {
    let text = std::fs::read_to_string("/etc/os-release")
        .or_else(|_| std::fs::read_to_string("/usr/lib/os-release"));
    let text = text.unwrap_or_default();
    let of = |key: &str| value_in(&text, key);
    (
        of("NAME").unwrap_or_else(|| "Linux".into()),
        of("VERSION_ID").unwrap_or_default(),
    )
}
/// The file is written as a shell reads it: `NAME="Ubuntu"` or `ID=arch`.
#[cfg(any(target_os = "linux", test))]
pub fn value_in(text: &str, key: &str) -> Option<String> {
    let mut lines = text.lines().filter_map(|line| line.split_once('='));
    let (_, value) = lines.find(|(name, _)| *name == key)?;
    Some(value.trim().trim_matches(['"', '\'']).to_owned())
}
#[cfg(target_os = "linux")]
fn cpu() -> &'static str {
    made_for()
}

fn made_for() -> &'static str {
    if cfg!(target_arch = "aarch64") {
        "arm64"
    } else {
        "x64"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn this_system_is_known() {
        let os = read();
        assert_eq!(os.os, std::env::consts::OS);
        assert_ne!(os.name, "");
        assert!(
            os.version.starts_with(|first: char| first.is_ascii_digit()),
            "{os:?}"
        );
        // The 16 that macOS says to an old program was never a version of its own
        assert!(
            !(cfg!(target_os = "macos") && os.version.starts_with("16")),
            "{os:?}"
        );
    }

    #[test]
    fn windows_11_is_not_called_10() {
        assert_eq!(name_of_windows("Windows 10 Pro", "26200"), "Windows 11 Pro");
        assert_eq!(name_of_windows("Windows 10 Pro", "19045"), "Windows 10 Pro");
        let server = "Windows Server 2025 Datacenter";
        assert_eq!(name_of_windows(server, "26100"), server);
    }

    #[test]
    fn a_linux_is_read_as_a_shell_reads_it() {
        let text =
            "PRETTY_NAME=\"Ubuntu 24.04 LTS\"\nNAME=\"Ubuntu\"\nVERSION_ID='24.04'\nID=ubuntu\n";
        assert_eq!(value_in(text, "NAME").as_deref(), Some("Ubuntu"));
        assert_eq!(value_in(text, "VERSION_ID").as_deref(), Some("24.04"));
        assert_eq!(value_in("NAME=\"Arch Linux\"", "VERSION_ID"), None);
    }
}
