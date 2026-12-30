use super::*;

#[test]
fn parts_that_are_cut_off_are_left_out() {
    assert_eq!(parts(b"\x03a=1\x01b"), [&b"a=1"[..], b"b"]);
    assert_eq!(parts(b"\x03a=1\x09b"), [&b"a=1"[..]]);
    assert_eq!(parts(b"\x05"), [] as [&[u8]; 0]);
}
