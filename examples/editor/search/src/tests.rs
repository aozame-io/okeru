use super::*;

fn all(text: &str, words: &str, ignores_case: bool) -> Vec<(usize, usize, String)> {
    let mut found = vec![];
    look(
        0,
        text.as_bytes(),
        words.as_bytes(),
        ignores_case,
        100,
        &mut found,
    );
    found
        .into_iter()
        .map(|one| (one.line, one.column, one.text))
        .collect()
}

#[test]
fn it_finds_words_in_their_lines() {
    let text = "Milk\n🐄 milk, MILK\r\nメモ milky";
    assert_eq!(
        all(text, "milk", true),
        [
            (1, 0, "Milk".into()),
            (2, 3, "🐄 milk, MILK\r".into()),
            (2, 9, "🐄 milk, MILK\r".into()),
            (3, 3, "メモ milky".into())
        ]
    );
    assert_eq!(all(text, "milk", false).len(), 2);
    assert_eq!(all(text, "メモ", true), [(3, 0, "メモ milky".into())]);
    assert_eq!(all(text, "", true), []);
    assert_eq!(all("mil", "milk", true), []);
}
