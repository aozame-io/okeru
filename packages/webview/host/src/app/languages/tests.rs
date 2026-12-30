use super::*;

#[derive(Deserialize)]
struct Case {
    tags: Vec<String>,
    wanted: String,
    best: Option<String>,
}

#[test]
fn each_person_gets_the_language_that_they_read_best() {
    let cases = include_str!("../../../../tests/languages.json");
    let cases: Vec<Case> = serde_json::from_str(cases).unwrap();
    assert!(cases.len() > 10);
    for Case { tags, wanted, best } in cases {
        let all: Vec<_> = tags.iter().map(|tag| (&**tag, &**tag)).collect();
        assert_eq!(
            best_of(&all, &wanted),
            best.as_deref(),
            "{tags:?}, {wanted}"
        );
    }
}
