use super::*;

#[test]
fn this_system_is_known() {
    let os = read();
    assert_eq!(os.os, consts::OS);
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
    let text = "PRETTY_NAME=\"Ubuntu 24.04 LTS\"\nNAME=\"Ubuntu\"\nVERSION_ID='24.04'\nID=ubuntu\n";
    assert_eq!(value_in(text, "NAME").as_deref(), Some("Ubuntu"));
    assert_eq!(value_in(text, "VERSION_ID").as_deref(), Some("24.04"));
    assert_eq!(value_in("NAME=\"Arch Linux\"", "VERSION_ID"), None);
}
