use std::{env, process};

use super::*;

#[test]
fn a_picture_is_a_file_of_its_own() {
    let folder = env::temp_dir().join(format!("okeru-notices-{}", process::id()));
    let picture = Picture::keep(&folder, b"dots").unwrap();
    assert_eq!(fs::read(picture.path(&folder)).unwrap(), b"dots");
    fs::remove_dir_all(folder).unwrap();
}

#[test]
fn only_a_time_that_comes_is_waited_for() {
    let at = |at: u64| {
        let text =
            format!(r#"{{"id":"a","title":"","body":"","silent":false,"buttons":[],"at":{at}}}"#);
        serde_json::from_str::<Notice>(&text).unwrap().waits()
    };
    assert_eq!(at(1), None);
    assert!(at(4_000_000_000_000).is_some());
}
