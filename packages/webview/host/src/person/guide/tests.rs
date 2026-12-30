use super::*;
use crate::app::texts::Given;

#[test]
fn a_version_that_nobody_knows_has_no_steps() {
    let named = |version, name: &str, language: &str| {
        let language = language.to_owned().try_into().unwrap();
        let texts = Texts::new(Given::new(), language);
        steps(version, &name.to_owned().try_into().unwrap(), &texts)
    };
    let of = |version| named(version, "メモ", "ja-JP");
    assert!(of((24, 6)).unwrap().contains("スイッチ"));
    assert_eq!(of((26, 2)), of((24, 6)));
    assert!(of((26, 3)).unwrap().contains("範囲"));
    for unknown in [(0, 0), (21, 6), (26, 4), (27, 0)] {
        assert_eq!(of(unknown), None);
    }
    assert!(named((24, 0), "Memo", "").unwrap().contains("“Memo”"));
}

#[test]
fn the_text_is_never_over_the_settings() {
    let screen = Place {
        x: 0.0,
        y: 0.0,
        width: 1400.0,
        height: 900.0,
    };
    let settings = |x, width, height| Place {
        x,
        y: 50.0,
        width,
        height,
    };
    let beside = |place: Place| place.beside((260.0, 200.0), &[screen]);
    assert_eq!(beside(settings(300.0, 700.0, 600.0)).unwrap().x, 1012.0);
    assert_eq!(beside(settings(600.0, 700.0, 600.0)).unwrap().x, 328.0);
    assert_eq!(beside(settings(100.0, 1200.0, 600.0)).unwrap().y, 662.0);
    assert_eq!(beside(settings(100.0, 1200.0, 800.0)), None);
}

#[test]
fn a_color_is_as_the_web_writes_it() {
    let look =
        |color: &str| serde_json::from_value::<Look>(serde_json::json!({ "color": color })).is_ok();
    assert!(look("#d92d20") && look("#ABCDEF"));
    for wrong in ["", "red", "#fff", "d92d20#", "#12345g"] {
        assert!(!look(wrong), "{wrong}");
    }
}
