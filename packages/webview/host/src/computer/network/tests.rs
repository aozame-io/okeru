use super::*;

#[test]
fn one_that_is_heard_twice_is_one() {
    let heard = |name: &str, way| (name.to_owned(), way);
    let found = gather([heard("a", 1), heard("b", 1), heard("a", 2)]);
    assert_eq!(found.len(), 2);
    assert_eq!(found[0].ways, [1, 2]);
    let many = (0..1000).map(|number| (number.to_string(), 0));
    assert_eq!(gather(many).len(), MOST);
}

#[test]
fn details_have_a_name_and_a_value() {
    let parts: [&[u8]; 5] = [b"rp=ipp/print", b"a=1=2", b"Color", b"=x", b"a=3"];
    let all = details(parts);
    assert_eq!(all.len(), 3);
    assert_eq!(all["rp"], "ipp/print");
    assert_eq!(all["a"], "1=2");
    assert_eq!(all["Color"], "");
}

#[test]
fn it_does_not_wait_for_ever() {
    Wait::try_from(3000).unwrap();
    assert!(Wait::try_from(0).is_err() && Wait::try_from(60_000).is_err());
}
