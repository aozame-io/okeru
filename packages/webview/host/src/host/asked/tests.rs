use super::*;

#[test]
fn only_the_few_questions_are_known() {
    assert!(
        matches!(Asked::read("read/3", b"{\"from\":0}"), Ok(Asked::Read(number, _)) if Ok(number) == "3".parse())
    );
    assert!(matches!(
        Asked::read("closing", b"true"),
        Ok(Asked::Closing(true))
    ));
    for unknown in ["", "read", "read/../a", "read/-1", "explode", "choose"] {
        assert!(Asked::read(unknown, b"").is_err(), "{unknown}");
    }
}
