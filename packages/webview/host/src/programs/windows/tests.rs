use std::ffi::OsStr;

use super::words::quoted;
use super::*;

#[test]
fn a_part_of_a_line_stays_one_part() {
    for (part, wanted) in [
        ("a", "a"),
        ("", r#""""#),
        ("a b", r#""a b""#),
        (r"C:\a b\", r#""C:\a b\\""#),
        (r#"a"b"#, r#""a\"b""#),
        (r#"a\" & calc"#, r#""a\\\" & calc""#),
    ] {
        assert_eq!(quoted(part), wanted);
    }
}

#[test]
fn programs_are_found_by_their_name() {
    assert!(found(OsStr::new("cmd")).unwrap().is_absolute());
    found(OsStr::new("cmd.exe")).unwrap();
    for wrong in ["okeru-none", ""] {
        assert!(found(OsStr::new(wrong)).is_err(), "{wrong}");
    }
}
