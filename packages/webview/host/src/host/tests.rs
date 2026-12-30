use super::*;

#[test]
fn whoever_says_to_be_another_is_refused() {
    let from = |origin: &str| {
        is_of_page(
            &Request::builder()
                .header("origin", origin)
                .body(vec![])
                .unwrap(),
        )
    };
    assert!(is_of_page(&Request::new(vec![])));
    assert!(from(WRITTEN.trim_end_matches('/')));
    for other in [
        "null",
        "http://localhost",
        "https://example.com",
        "app://other",
    ] {
        assert!(!from(other), "{other}");
    }
}
