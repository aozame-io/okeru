use super::*;

#[test]
fn an_id_is_no_way_to_another_folder() {
    let is_id = |id: &str| AppId::try_from(id.to_owned()).is_ok();
    assert!(is_id("io.example.app") && is_id("io.example.App-2.test-0a1b"));
    for wrong in ["", "app", "../app", "a..b", ".a", "a.", "a/b.c", "a.b\n"] {
        assert!(!is_id(wrong), "{wrong}");
    }
    assert!(!is_id(&format!("a.{}", "b".repeat(300))));
}

#[test]
fn a_service_has_a_name_and_a_way() {
    let is_service = |name: &str| ServiceType::try_from(name.to_owned()).is_ok();
    assert!(is_service("_ipp._tcp") && is_service("_sleep-proxy._udp") && is_service("_a1._tcp"));
    for wrong in [
        "ipp",
        "_ipp",
        "_IPP._tcp",
        "_-a._tcp",
        "_a--b._tcp",
        "_123._tcp",
        "_a._tcp.local",
        "_services._dns-sd._udp",
        "_abcdefghijklmnop._tcp",
    ] {
        assert!(!is_service(wrong), "{wrong}");
    }
}

#[test]
fn a_name_is_of_something_right_in_the_folder() {
    let is_name = |name: &str| EntryName::try_from(name.to_owned()).is_ok();
    assert!(is_name("a.txt") && is_name("メモ") && is_name("..a"));
    for wrong in ["", ".", "..", "../a", "a/b", "/etc", "a.txt/"] {
        assert!(!is_name(wrong), "{wrong}");
    }
}
