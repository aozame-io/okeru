//! What the page and the window say to each other is written twice: here in Rust, and in `src/` in TypeScript. `messages.json` has all of
//! it. This looks at the side of the window, and `tests/messages.test.ts` at the side of the page.
use std::env::consts::OS;
use std::path::Path;

use serde_json::{Value, json};

use crate::app::about::About;
use crate::app::allowed::Allowed;
use crate::app::launch::{page_for_file, page_for_link};
use crate::computer::network::Device;
use crate::computer::{bluetooth, device, load, os, power, usb};
use crate::files::{Files, Handle};
use crate::host::asked::{Arrived, Asked, Given, Launched, Listed};
use crate::host::mail::Handed;
use crate::names::WindowName;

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
        let is_text = name.contains("write/")
            || name.starts_with("fetchsend")
            || name == "copy"
            || name == "changed"
            || name == "language"
            || name.starts_with("type")
            || name == "noticepicture"
            || name.starts_with("unnoti");
        let body = match question.get("body") {
            None => String::new(),
            Some(Value::String(text)) if is_text => text.clone(),
            Some(body) => body.to_string(),
        };
        // What goes to another window comes after the line
        let body = match question.get("sent") {
            None => body,
            Some(sent) => format!("{body}\n{}", sent.as_str().unwrap()),
        };
        let read = Asked::read(name, body.as_bytes());
        let is_here = question.get("only").is_none_or(|only| only == OS)
            && question.get("not").is_none_or(|other| other != OS);
        assert_eq!(read.is_ok(), is_here, "{name}: {:?}", read.err());
    }
}

#[test]
fn what_is_fetched_is_asked_for_in_a_line() {
    for line in messages()["fetch"].as_array().unwrap() {
        let read = Asked::read("fetch", format!("{line}\nmilk\n").as_bytes());
        assert!(
            matches!(read, Ok(Asked::Fetch(_))),
            "{line}: {:?}",
            read.err()
        );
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
        ("identity", json!({ "reason": "" }), "has 0 letters"),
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
        ("explode", json!(null), "no such question"),
        (
            "run",
            json!({ "page": "a", "args": ["\0"] }),
            "did not match",
        ),
        ("output/x", json!(null), "no number"),
        ("terminal/1", json!({ "columns": 0, "rows": 1 }), "nonzero"),
        ("launched", json!(null), "invalid type"),
        ("help", json!({ "name": "", "files": [] }), "letters"),
        (
            "help",
            json!({ "name": "a", "files": ["/etc/passwd"] }),
            "invalid type",
        ),
        ("explode", json!(null), "no such question"),
    ] {
        let error = Asked::read(name, body.to_string().as_bytes()).err();
        let error = error.unwrap_or_default();
        assert!(error.contains(why), "{name}: {error}");
    }
}

#[test]
fn the_app_is_read_as_it_was_written() {
    let mut written = messages()["about"].clone();
    // Nothing else is a whole path there
    if cfg!(windows) {
        written["files"]["write"][1] = r"C:\srv\data".into();
    }
    let about: About = serde_json::from_value(written.clone()).unwrap();
    assert_eq!(about.background(false), Some([255, 0, 170]));
    assert_eq!(about.background(true), Some([17, 17, 17]));
    assert!(about.reuses);
    let link = page_for_link(&about.links, "web+memo:1");
    assert_eq!(link.unwrap(), "/open?link=web%2Bmemo%3A1");
    assert_eq!(page_for_file(&about.kinds, Path::new("a.txt")), "/open");
    assert!(about.has_page("/new?a=%20#b"));
    assert_eq!(about.file_menu[0].url.as_ref(), "/open");
    // Any program can open the app with an address
    assert!(!about.has_page("/new?a=%20#c") && !about.has_page("https://example.com/"));
    assert!(about.overlay && about.click_through && about.error_log);
    assert_eq!(
        serde_json::from_str::<Value>(&Allowed::new(about.allow).names()).unwrap(),
        written["allow"]
    );
    // Nobody chooses in place of the person
    assert!(!about.test);
    let mut other = written.clone();
    other["backgroundDark"] = Value::Null;
    let light: About = serde_json::from_value(other.clone()).unwrap();
    assert_eq!(light.background(true), Some([255, 0, 170]));
    other["id"] = "../app".into();
    assert!(serde_json::from_value::<About>(other).is_err());
}

#[test]
fn the_power_is_told_as_it_is_written() {
    let told = serde_json::to_value(power::read()).unwrap();
    let names = |value: &Value| {
        value
            .as_object()
            .unwrap()
            .keys()
            .cloned()
            .collect::<Vec<_>>()
    };
    assert_eq!(names(&told), names(&messages()["power"]));
}

#[test]
fn the_computer_is_told_as_it_is_written() {
    fn names(value: &Value) -> Vec<&String> {
        value.as_object().unwrap().keys().collect()
    }
    let messages = messages();
    let told = json!({
        "system": os::read(),
        "device": device::read().unwrap(),
        "load": load::read().unwrap(),
    });
    for name in names(&told) {
        assert_eq!(names(&told[name]), names(&messages[name]), "{name}");
    }
    let part = |all: &Value| {
        names(&all["load"]["cpu"])
            .into_iter()
            .cloned()
            .collect::<Vec<_>>()
    };
    assert_eq!(part(&told), part(&messages));
}

#[test]
fn a_device_is_given_as_it_is_written() {
    let written = &messages()["networkDevice"];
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
    let given = serde_json::to_value(given).unwrap();
    assert_eq!(given, messages()["given"]);
}

#[test]
fn a_launch_is_given_as_it_is_written() {
    let launched = Launched {
        target: "/open?link=web%2Bmemo%3A1".into(),
        files: vec![Given::new(&Files::default(), Path::new("/none/メモ.txt"))],
    };
    let launched = serde_json::to_value([launched]).unwrap();
    assert_eq!(launched, messages()["launched"]);
}

#[test]
fn what_another_window_has_sent_is_given_as_it_is_written() {
    let written = &messages()["arrived"];
    let handed = Handed {
        number: 3,
        text: "[1]".into(),
        files: vec![Handle {
            path: "/none/メモ.txt".into(),
            is_for_reading: false,
        }],
    };
    let arrived = Arrived::new(&Files::default(), handed);
    assert_eq!(serde_json::to_value(&arrived).unwrap(), *written);
    assert!(arrived.told().body().ends_with(b"\n[1]"));
    let listed = Listed {
        id: WindowName::given("WindowId(1)"),
        title: "メモ".into(),
        is_own: true,
    };
    assert_eq!(serde_json::to_value(listed).unwrap(), messages()["listed"]);
}
