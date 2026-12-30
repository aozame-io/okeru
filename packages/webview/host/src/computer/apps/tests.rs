use super::*;

#[test]
fn an_app_with_two_windows_is_there_once() {
    let app = |id: &str, is_front| App {
        id: id.into(),
        name: id.to_uppercase(),
        is_front,
    };
    let some = Some(false);
    let all = vec![
        app("b", some),
        app("a", some),
        app("b", Some(true)),
        app("a", some),
    ];
    assert_eq!(once(all), [app("a", some), app("b", Some(true))]);
    assert_eq!(once(vec![app("a", None)]), [app("a", None)]);
}

#[test]
fn an_app_is_told_as_it_is_written() {
    let messages: serde_json::Value =
        serde_json::from_str(include_str!("../../../../tests/messages.json")).unwrap();
    let app = App {
        id: "com.apple.Safari".into(),
        name: "Safari".into(),
        is_front: Some(true),
    };
    assert_eq!(serde_json::to_value([app]).unwrap(), messages["apps"]);
}

#[cfg(target_os = "linux")]
#[test]
fn the_units_of_a_desktop_have_the_id_of_the_app() {
    for (unit, id) in [
        (
            "app-gnome-org.mozilla.firefox-1234.scope",
            Some("org.mozilla.firefox"),
        ),
        ("app-flatpak-org.gimp.GIMP-77.scope", Some("org.gimp.GIMP")),
        ("app-org.kde.konsole-9.scope", Some("org.kde.konsole")),
        (
            r"app-gnome-google\x2dchrome-12.scope",
            Some("google-chrome"),
        ),
        ("app-org.kde.kate@5f3a.service", Some("org.kde.kate")),
        ("app-org.kde.kalendarac@autostart.service", None),
        ("dbus.service", None),
        ("init.scope", None),
    ] {
        assert_eq!(on_linux::id_in(unit).as_deref(), id, "{unit}");
    }
}
