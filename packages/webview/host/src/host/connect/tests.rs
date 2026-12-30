use std::net::IpAddr;

use super::*;

fn address(text: &str) -> WebAddress {
    WebAddress::try_from(text.to_owned()).unwrap()
}

fn nobody(name: &str) -> Vec<IpAddr> {
    panic!("nobody has to look up {name}")
}

fn some(name: &str) -> Vec<IpAddr> {
    match name {
        "router.example" | "router.a.example" => vec!["192.168.1.1".parse().unwrap()],
        "both.example" => vec!["8.8.8.8".parse().unwrap(), "::1".parse().unwrap()],
        "unknown.example" => vec![],
        _ => vec!["8.8.8.8".parse().unwrap()],
    }
}

fn allows(rules: &[&str], text: &str, look: Look) -> bool {
    let rules = rules
        .iter()
        .map(|rule| Rule::try_from((*rule).to_owned()).unwrap());
    may(&rules.collect::<Vec<_>>(), &address(text), look)
}

#[test]
fn a_name_is_only_that_name() {
    let api = ["https://api.example.com"];
    assert!(allows(&api, "https://api.example.com/v1?a=b", nobody));
    assert!(allows(&api, "https://API.example.com:443/", nobody));
    for other in [
        "http://api.example.com/",
        "https://api.example.com:8443/",
        "https://example.com/",
        "https://a.api.example.com/",
        "https://api.example.com.evil.example/",
        "https://api.example.com./",
        "https://evil.example/https://api.example.com",
        "https://127.0.0.1/",
    ] {
        assert!(!allows(&api, other, nobody), "{other}");
    }
    assert!(!allows(&[], "https://example.com/", nobody));
}

#[test]
fn a_star_is_for_all_that_is_before_the_name() {
    let rules = ["https://*.example.com:*", "http://localhost:*"];
    assert!(allows(&rules, "https://a.example.com/", some));
    assert!(allows(&rules, "https://a.b.example.com:8443/", some));
    assert!(allows(&rules, "http://localhost:11434/api", nobody));
    for other in [
        "https://example.com/",
        "https://aexample.com/",
        "https://localhost/",
        "http://127.0.0.1:11434/",
    ] {
        assert!(!allows(&rules, other, nobody), "{other}");
    }
}

#[test]
fn all_of_the_web_is_not_what_is_at_home() {
    let all = ["https://*"];
    assert!(allows(&all, "https://example.com/", some));
    assert!(allows(&all, "https://unknown.example/", some));
    assert!(allows(&all, "https://8.8.8.8/", nobody));
    assert!(!allows(&all, "https://example.com:8443/", some));
    assert!(allows(&["https://*:*"], "https://example.com:8443/", some));
    for home in [
        "https://localhost/",
        "https://a.localhost/",
        "https://printer/",
        "https://printer.local/",
        "https://printer.local./",
        "https://127.0.0.1/",
        "https://0x7f.1/",
        "https://2130706433/",
        "https://0.0.0.0/",
        "https://10.0.0.1/",
        "https://172.16.0.1/",
        "https://192.168.0.1/",
        "https://169.254.169.254/",
        "https://100.64.0.1/",
        "https://[::1]/",
        "https://[::]/",
        "https://[::ffff:127.0.0.1]/",
        "https://[::ffff:8.8.8.8]/",
        "https://[64:ff9b::7f00:1]/",
        "https://[2002:7f00:1::]/",
        "https://[fd00::1]/",
        "https://[fe80::1]/",
    ] {
        assert!(!allows(&all, home, nobody), "{home}");
        assert!(allows(&["local"], home, nobody), "{home}");
    }
    assert!(!allows(&all, "https://router.example/", some));
    assert!(!allows(&all, "https://both.example/", some));
    assert!(allows(&["local"], "http://router.example/", some));
    // With one that leads to both, the system might take either
    assert!(!allows(&["local"], "http://both.example/", some));
    assert!(allows(
        &["local", "https://*"],
        "https://both.example/",
        some
    ));
    // The maker has not written what stands for the star
    assert!(!allows(
        &["https://*.a.example"],
        "https://router.a.example/",
        some
    ));
    assert!(allows(
        &["https://router.example"],
        "https://router.example/",
        nobody
    ));
    let both = ["http://*.a.example", "local"];
    assert!(allows(&both, "http://router.a.example/", some));
    assert!(allows(&["http://*.a.example"], "http://b.a.example/", some));
    assert!(!allows(&["local"], "https://example.com/", some));
}

#[test]
fn all_is_not_what_is_at_home() {
    assert!(allows(&["all"], "https://example.com:8443/", some));
    for other in [
        "http://example.com/",
        "https://router.example/",
        "https://192.168.0.1/",
    ] {
        assert!(!allows(&["all"], other, some), "{other}");
    }
    assert!(allows(&["all", "local"], "https://router.example/", some));
}

#[test]
fn the_page_is_held_to_the_same() {
    let policy = |rules: &[&str]| {
        let rules = rules
            .iter()
            .map(|rule| Rule::try_from((*rule).to_owned()).unwrap());
        policy(&rules.collect::<Vec<_>>(), false)
    };
    let nothing = policy(&[]).unwrap();
    assert!(nothing.starts_with("default-src 'self' "));
    assert!(!nothing.contains('*'), "{nothing}");
    let some = policy(&["https://a.example", "http://*.b.example:*", "https://*"]).unwrap();
    let added = some.strip_prefix(&nothing).unwrap();
    assert_eq!(
        added,
        " https://a.example:443 wss://a.example:443 http://*.b.example:* ws://*.b.example:* https://*:443 wss://*:443"
    );
    let home = policy(&["local"]).unwrap();
    assert!(home.contains(" ws://127.0.0.1:*") && !home.contains("//*:"));
    assert_eq!(policy(&["https://a.example", "all"]), None);
}

#[test]
fn what_is_not_encrypted_can_lead_home() {
    assert!(!allows(&["http://*"], "http://example.com/", some));
    let both = ["http://*", "local"];
    assert!(allows(&both, "http://example.com/", some));
    assert!(allows(&both, "http://192.168.0.1/", nobody));
    assert!(!allows(&both, "https://example.com/", some));
}

#[test]
fn an_address_is_one_of_the_web() {
    for wrong in [
        "",
        "/api",
        "file:///etc/passwd",
        "app://localhost/",
        "ftp://example.com/",
        "https://",
        "https://me@example.com/",
        "https://:secret@example.com/",
    ] {
        assert!(WebAddress::try_from(wrong.to_owned()).is_err(), "{wrong}");
    }
}

/// `tests/addresses.json`, which the tests of `src/` read as well.
#[test]
fn a_rule_is_read_as_where_it_is_written() {
    let all: serde_json::Value =
        serde_json::from_str(include_str!("../../../../tests/addresses.json")).unwrap();
    for (kind, is_right) in [("right", true), ("wrong", false)] {
        for rule in all[kind].as_array().unwrap() {
            let read = serde_json::from_value::<Rule>(rule.clone());
            assert_eq!(read.is_ok(), is_right, "{rule}");
        }
    }
}
