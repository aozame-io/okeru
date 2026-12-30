use super::*;

/// The numbers are those of macOS 15.
#[test]
fn a_key_with_fn_is_another_one() {
    for (key, its, is_same) in [
        ("Cmd+Space", 256, true),
        ("Cmd+Shift+Space", 256, false),
        ("Ctrl+F", 135_168, false),
        ("A", 131_072, false),
        ("Ctrl+Up", 135_168, true),
        ("F11", 131_072, true),
    ] {
        let parsed: HotKey = key.parse().unwrap();
        assert_eq!(is_held(&parsed, its), is_same, "{key}");
    }
}

#[test]
fn the_libraries_have_the_same_names_for_the_keys() {
    for (code, key) in [
        (0x00, "A"),
        (0x15, "4"),
        (0x1b, "-"),
        (0x30, "Tab"),
        (0x31, "Space"),
        (0x32, "`"),
        (0x35, "Escape"),
        (0x67, "F11"),
        (0x7e, "Up"),
    ] {
        let key: HotKey = format!("Cmd+{key}").parse().unwrap();
        assert!(is_at(&key, code), "{}", key.key);
        assert!(!is_at(&key, code + 1), "{}", key.key);
    }
}
