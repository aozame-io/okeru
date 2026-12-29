//! What the page and the window say to each other is written twice: here in Rust, and in `src/` in TypeScript. `messages.json` has all of
//! it. This looks at the side of the window, and `tests/messages.test.ts` at the side of the page.
use crate::about::About;
use crate::allowed::Allowed;
use crate::asked::{Asked, Given};
use crate::bluetooth;
use crate::files::Files;
use crate::network::Device;
use crate::usb;
use serde_json::{Value, json};
use std::env::consts::OS;
use std::path::Path;

fn messages() -> Value {
    serde_json::from_str(include_str!("../../tests/messages.json")).unwrap()
}

#[test]
fn the_window_understands_all_that_the_page_asks() {
    let messages = messages();
    let asked = messages["asked"].as_array().unwrap();
    assert!(asked.len() > 20);
    for question in asked {
        let name = question["name"].as_str().unwrap();
        let is_text = name.starts_with("write") || name == "copy" || name == "unnotify";
        let body = match question.get("body") {
            None => String::new(),
            Some(Value::String(text)) if is_text => text.clone(),
            Some(body) => body.to_string(),
        };
        let read = Asked::read(name, body.as_bytes());
        let is_here = question.get("only").is_none_or(|only| only == OS)
            && question.get("not").is_none_or(|other| other != OS);
        assert_eq!(read.is_ok(), is_here, "{name}: {:?}", read.err());
    }
}

#[test]
fn what_is_wrong_is_refused_with_a_reason() {
    for (name, body, why) in [
        ("menu", json!([{ "role": "explode" }]), "unknown variant"),
        ("menu", json!([{ "id": " quit" }]), "begin with a space"),
        ("within/2", json!({ "name": "../a" }), "not a name"),
        ("say", json!({ "text": 1, "asks": true }), "invalid type"),
        ("way/2", json!(-1), "invalid value"),
        (
            "find",
            json!({ "service": "_services._dns-sd._udp", "wait": 3000 }),
            "has to have",
        ),
        (
            "find",
            json!({ "service": "_ipp._tcp", "wait": 0 }),
            "it can wait",
        ),
        ("list/x", json!(null), "no number"),
        ("run", json!(null), "no such question"),
    ] {
        let error = Asked::read(name, body.to_string().as_bytes()).err();
        let error = error.unwrap_or_default();
        assert!(error.contains(why), "{name}: {error}");
    }
}

#[test]
fn the_app_is_read_as_it_was_written() {
    let written = &messages()["about"];
    let about: About = serde_json::from_value(written.clone()).unwrap();
    assert_eq!(about.background, Some([255, 0, 170]));
    assert_eq!(
        serde_json::from_str::<Value>(&Allowed::new(about.allow).names()).unwrap(),
        written["allow"]
    );
    let mut other = written.clone();
    other["id"] = "../app".into();
    assert!(serde_json::from_value::<About>(other).is_err());
}

#[test]
fn a_device_is_given_as_it_is_written() {
    let written = &messages()["device"];
    let device: Device = serde_json::from_value(written.clone()).unwrap();
    assert_eq!(&serde_json::to_value(device).unwrap(), written);
}

#[test]
fn a_usb_device_is_given_as_it_is_written() {
    let written = &messages()["usb"];
    let device: usb::Device = serde_json::from_value(written.clone()).unwrap();
    assert_eq!(&serde_json::to_value(device).unwrap(), written);
}

#[test]
fn a_bluetooth_device_is_given_as_it_is_written() {
    let written = &messages()["bluetooth"];
    let device: bluetooth::Device = serde_json::from_value(written.clone()).unwrap();
    assert_eq!(&serde_json::to_value(device).unwrap(), written);
}

#[test]
fn a_file_is_given_as_it_is_written() {
    let given = Given::new(&Files::default(), Path::new("/none/メモ.txt"));
    assert_eq!(serde_json::to_value(given).unwrap(), messages()["given"]);
}
