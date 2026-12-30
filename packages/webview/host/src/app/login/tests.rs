use super::entry;

#[test]
fn nothing_in_a_path_is_read_as_something_else() {
    let entry = entry("a.b", "A\nExec=bad", "/a b/$c/100%", true);
    assert!(entry.contains("Name=A Exec=bad\n"));
    assert!(entry.contains("Exec=\"/a b/\\\\$c/100%%\" --hidden\n"));
    assert_eq!(entry.lines().count(), 5);
}
