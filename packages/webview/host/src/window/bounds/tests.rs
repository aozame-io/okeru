use super::*;

#[test]
fn a_size_that_no_window_has_is_brought_back() {
    let sides: (Side, Side) = serde_json::from_str("[0, 1e300]").unwrap();
    assert_eq!((sides.0.0, sides.1.0), (120.0, 20_000.0));
    assert!(serde_json::from_str::<Side>("null").is_err());
}
