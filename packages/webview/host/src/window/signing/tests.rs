use super::*;

#[test]
fn only_the_link_that_is_waited_for_is_kept() {
    let all: Vec<Links> =
        serde_json::from_str(r#"[{ "scheme": "notes", "page": "/open?link=%s" }]"#).unwrap();
    let back = BackLink::try_from("Notes://signed-in".to_owned()).unwrap();
    let is_awaited = |link: &str| is_awaited(&all, &back, link);
    assert!(is_awaited("notes://signed-in?code=a%20b") && is_awaited("notes://signed-in"));
    for other in [
        "notes://item/3",
        "notes://signed",
        "notes://signé",
        "other://signed-in",
        "notes://signed-in\n",
    ] {
        assert!(!is_awaited(other), "{other}");
    }
}
