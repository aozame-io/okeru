use super::*;

#[test]
fn a_question_is_heard_once() {
    let with = |number: &str| {
        let request = Request::builder().header("x-okeru-number", number);
        request.body(vec![]).unwrap()
    };
    let once = Once::default();
    let told = |name: &str, number: &str| {
        let answer = once.again(name, &with(number))?;
        Some((answer.status().as_u16(), answer.body().to_vec()))
    };
    let is_ok = |body| answer(StatusCode::OK, "text/plain", body);
    assert_eq!(told("write/3", "1-1"), None);
    assert_eq!(told("write/3", "1-2"), None);
    assert_eq!(told("write/3", "1-1").unwrap().0, 425);
    once.keep(&with("1-1"), &is_ok(vec![1]));
    assert_eq!(told("write/3", "1-1"), Some((200, vec![1])));
    once.keep(&with("1-2"), &is_ok(vec![1; 2000]));
    assert_eq!(told("write/3", "1-2").unwrap().0, 425);
    assert_eq!(told("read/3", "1-2"), None);
    assert!(once.again("write/3", &Request::new(vec![])).is_none());
}

#[test]
fn a_question_without_the_word_is_not_from_the_page() {
    let with = |word: &str| Request::builder().header(PASS, word).body(vec![]).unwrap();
    let pass = Pass::new();
    assert!(pass.is_with(&with(pass.word())));
    assert!(!pass.is_with(&with(Pass::new().word())));
    assert!(!pass.is_with(&Request::new(vec![])));
}
