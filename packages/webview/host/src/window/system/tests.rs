use super::*;

#[cfg(target_os = "linux")]
#[test]
fn a_title_has_no_letter_to_press() {
    for (label, word) in [
        ("_Save", "Save"),
        ("Ö_ffnen", "Öffnen"),
        ("保存(_S)", "保存"),
        ("저장 (_S)", "저장"),
    ] {
        assert_eq!(without_key(label), word);
    }
}

#[test]
fn only_addresses_of_a_browser_are_opened() {
    assert!(is_for_browser("https://example.com") && is_for_browser("MAILTO:a@example.com"));
    for other in [
        "file:///etc/passwd",
        "calc.exe",
        "javascript:1",
        "あああああ",
    ] {
        assert!(!is_for_browser(other), "{other}");
    }
}
