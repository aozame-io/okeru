use std::{env, process};

use super::*;

#[test]
fn it_is_kept_and_what_makes_no_sense_is_not_used() {
    let folder = env::temp_dir().join(format!("okeru-webview-placed-{}", process::id()));
    let (first, other) = (Kind::of("index.html#a"), Kind::of("settings.html?a=1"));
    assert_eq!(Kind::of(""), first);
    assert_eq!(Placed::read(&folder, &first), None);
    assert_eq!(Placed::read(&folder, &other), None);
    let placed = Placed {
        width: Length(640.0),
        height: Length(480.0),
        at: Some((Spot(-20), Spot(40))),
        maximized: true,
    };
    placed.clone().keep(&folder, &first);
    assert_eq!(Placed::read(&folder, &first), Some(placed.clone()));
    let small = Placed {
        maximized: false,
        ..placed
    };
    small.clone().keep(&folder, &other);
    assert_eq!(Placed::read(&folder, &first), Some(placed));
    assert_eq!(Placed::read(&folder, &other), Some(small));
    for text in [
        "",
        "{}",
        r#"{"width":0,"height":480,"at":null,"maximized":false}"#,
        r#"{"width":640,"height":480,"at":[2147483647,0],"maximized":false}"#,
    ] {
        fs::write(Placed::file(&folder), text).unwrap();
        assert_eq!(Placed::read(&folder, &first), None, "{text}");
    }
    fs::remove_dir_all(folder).unwrap();
}

#[test]
fn what_the_page_wants_goes_before_what_was_kept() {
    let kept = Placed {
        at: Some((Spot(10), Spot(20))),
        maximized: true,
        ..Placed::default()
    };
    assert_eq!(kept.clone().with(Wanted::default(), 2.0), kept);
    let wanted = serde_json::from_str(r#"{"width":400,"left":100}"#).unwrap();
    let placed = kept.with(wanted, 2.0);
    assert_eq!(placed.size(), LogicalSize::new(400.0, 800.0));
    assert_eq!(placed.at, Some((Spot(200), Spot(20))));
    assert!(!placed.is_maximized());
}

#[test]
fn a_window_that_nobody_could_reach_is_not_put_there() {
    let screen = |at| is_within(at, (0, 0), (1920, 1080));
    assert!(screen((0, 0)) && screen((-8, 0)) && screen((1800, 1000)));
    assert!(!screen((1900, 0)) && !screen((0, 1070)) && !screen((0, -400)));
    assert!(is_within((-1500, 20), (-1920, 0), (1920, 1080)));
    assert!(!is_within((i32::MIN, i32::MAX), (0, 0), (1920, 1080)));
}
