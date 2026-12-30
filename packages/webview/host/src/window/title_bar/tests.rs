use super::*;

#[test]
fn a_bar_is_never_higher_than_a_window() {
    let bar: Bar =
        serde_json::from_str(r#"{ "height": 1e300, "button": [1, 2, 3, 4] }"#).unwrap();
    assert_eq!(bar.height, Height(400.0));
    serde_json::from_str::<Hold>(r#""middle""#).unwrap_err();
}
