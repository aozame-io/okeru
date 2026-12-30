use super::*;

#[test]
fn a_version_is_read() {
    assert_eq!(version("26.3.0\0\0"), (26, 3));
    assert_eq!(version("24"), (24, 0));
    assert_eq!(version(""), (0, 0));
}

#[test]
fn only_what_the_person_is_asked_for_has_a_page() {
    let id = AppId::try_from("io.example.app".to_owned()).unwrap();
    assert!(address(What::Tray, &id).is_none());
    assert_eq!(
        address(What::Camera, &id).is_some(),
        !cfg!(target_os = "linux")
    );
    assert_eq!(
        address(What::Paste, &id).is_some(),
        cfg!(target_os = "macos")
    );
}
