#[cfg(target_os = "linux")]
use gtk::glib::VariantDict;

use super::*;

#[test]
fn what_is_too_much_is_brought_back() {
    let part: Part = serde_json::from_str("7.5").unwrap();
    assert_eq!(part, Part(1.0));
    #[cfg(unix)]
    serde_json::from_str::<Count>("-1").unwrap_err();
}

#[cfg(target_os = "linux")]
#[test]
fn a_dock_understands_what_it_hears() {
    let id = "io.example.app".to_owned().try_into().unwrap();
    let badge = Some(Badge { count: None });
    let marks = Marks {
        badge,
        running: vec![],
    };
    let said = marks.said(&id);
    assert_eq!(said.type_().as_str(), "(sa{sv})");
    assert_eq!(
        said.child_get::<String>(0),
        "application://io.example.app.desktop"
    );
    let says = VariantDict::new(Some(&said.child_value(1)));
    assert_eq!(says.lookup::<i64>("count"), Ok(Some(1)));
    assert_eq!(says.lookup::<bool>("progress-visible"), Ok(Some(false)));
}
