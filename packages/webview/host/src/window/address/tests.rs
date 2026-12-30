use super::*;

#[test]
fn a_server_of_this_computer_is_not_the_page() {
    assert!(is_own("app://localhost/a") && is_own(WRITTEN));
    assert_eq!(is_own("http://app.localhost/a"), cfg!(windows));
    for other in [
        "http://app.localhost:8080/",
        "http://app.localhost.example.com/",
        "https://app.localhost/",
        "http://localhost/",
        "app://other/",
        "about:blank",
    ] {
        assert!(!is_own(other), "{other}");
    }
}
