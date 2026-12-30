use ed25519_compact::{KeyPair, Seed};
use serde_json::json;

#[cfg(unix)]
use super::signed::Release;
use super::signed::Told;
use super::*;
use crate::names::UpdateFolder;

fn hex(bytes: &[u8]) -> String {
    let two = |all: String, byte: &u8| format!("{all}{byte:02x}");
    bytes.iter().fold(String::new(), two)
}
fn pair(seed: u8) -> KeyPair {
    KeyPair::from_seed(Seed::new([seed; 32]))
}
fn signed(pair: &KeyPair, what: &[u8]) -> String {
    hex(pair.sk.sign(what, None).as_ref())
}
fn source() -> Source {
    serde_json::from_value(json!({
        "from": "https://example.com/latest",
        "publicKey": hex(pair(1).pk.as_ref()),
        "file": "update-linux-x64.json",
    }))
    .unwrap()
}
fn told(by: &KeyPair, id: &str, target: &str) -> Vec<u8> {
    let signed_text = json!({
        "id": id, "for": target, "version": "1.2.4", "file": "a.deb", "size": 3,
        "signature": signed(by, b"new"),
    })
    .to_string();
    let signature = signed(by, signed_text.as_bytes());
    json!({ "signed": signed_text, "signature": signature })
        .to_string()
        .into_bytes()
}
fn why(text: &[u8]) -> String {
    let id = AppId::try_from("io.example.app".to_owned()).unwrap();
    let read = release_in(text, &source(), &id);
    read.err().map_or_default(|error| error.to_string())
}

#[test]
fn only_what_the_maker_signed_for_this_app_is_taken() {
    let own = "update-linux-x64.json";
    let good = told(&pair(1), "io.example.app", own);
    assert_eq!(why(&good), "");
    assert!(why(&told(&pair(2), "io.example.app", own)).contains("not signed"));
    assert!(why(&told(&pair(1), "io.example.other", own)).contains("another app"));
    let other = told(&pair(1), "io.example.app", "update-windows.json");
    assert!(why(&other).contains("another app"));
    let changed = String::from_utf8(good).unwrap().replace("1.2.4", "9.9.9");
    assert!(why(changed.as_bytes()).contains("not signed"));
    assert!(!why(b"{}").is_empty() && !why(b"<html>").is_empty());
}

#[test]
fn a_file_is_taken_only_as_it_was_signed() {
    let path = std::env::temp_dir().join(format!("okeru-update-{}", std::process::id()));
    let told: Told =
        serde_json::from_slice(&told(&pair(1), "io.example.app", "update-linux-x64.json")).unwrap();
    let release: Release = serde_json::from_str(&told.signed).unwrap();
    for (inside, is_right) in [("new", true), ("old", false), ("newer", false), ("", false)] {
        fs::write(&path, inside).unwrap();
        assert_eq!(check_file(&path, &release, &source()).is_ok(), is_right);
    }
    fs::remove_file(&path).unwrap();
    assert!(check_file(&path, &release, &source()).is_err());
}

#[test]
fn an_old_version_is_not_a_newer_one() {
    let newer = |than, version| is_newer(than, version).unwrap();
    assert!(newer("1.9.0", "1.10.0") && newer("1.0.0-beta.9", "1.0.0-beta.10"));
    assert!(newer("1.0.0-rc.1", "1.0.0"));
    assert!(!newer("1.2.3", "1.2.3") && !newer("1.2.3", "1.2.2"));
    assert!(!newer("1.0.0", "1.0.0-rc.1") && !newer("1.0.0+1", "1.0.0+2"));
    is_newer("1.2", "1.3").unwrap_err();
}

#[test]
fn newer_versions_come_over_https_and_into_one_folder() {
    for wrong in ["http://example.com", "file:///etc", "https://a b"] {
        assert!(UpdateFolder::try_from(wrong.to_owned()).is_err(), "{wrong}");
    }
    for wrong in ["../a", "a/b", "a\\b", ".a", "-o", "a b", "a?b", ""] {
        assert!(UpdateFile::try_from(wrong.to_owned()).is_err(), "{wrong}");
    }
}
