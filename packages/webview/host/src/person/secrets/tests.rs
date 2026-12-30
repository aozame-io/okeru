use super::*;

#[test]
fn an_error_does_not_have_the_secret() {
    let long = "hunter2".repeat(400);
    for wrong in [
        r#""hunter2""#.to_owned(),
        r#"{ "name": "", "text": "hunter2" }"#.to_owned(),
        r#"{ "name": "a", "text": ["hunter2"] }"#.to_owned(),
        r#"{ "name": "a", "text": "hunter2\u0000" }"#.to_owned(),
        format!(r#"{{ "name": "a", "text": "{long}" }}"#),
    ] {
        let error = Secret::read(wrong.as_bytes()).err().unwrap_or_default();
        assert!(error.contains("2560") && !error.contains("hunter2"));
    }
    Secret::read(br#"{ "name": "a", "text": null }"#).unwrap();
}
