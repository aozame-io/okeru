use super::*;

fn of(given: &str, language: &str) -> Texts {
    let given = serde_json::from_str(given).unwrap();
    Texts::new(given, language.to_owned().try_into().unwrap())
}

#[test]
fn the_words_of_the_app_go_before_those_of_the_window() {
    let close = |given, language| of(given, language).say(Text::Close);
    assert_eq!(close("{}", "ja-JP"), "閉じる");
    assert_eq!(close("{}", "zh-CN"), "关闭");
    assert_eq!(close("{}", "zh-TW"), "關閉");
    assert_eq!(close("{}", "ko"), "Close");
    assert_eq!(close("{}", ""), "Close");
    assert_eq!(close(r#"{"close":"Bye"}"#, "ja"), "Bye");
    let korean = r#"{"close":{"ko":"닫기"}}"#;
    assert_eq!(close(korean, "ko-KR"), "닫기");
    assert_eq!(close(korean, "ja"), "閉じる");
    assert_eq!(close(korean, "fr"), "Close");
    assert_eq!(close(r#"{"close":{"en":"Leave"}}"#, "fr"), "Leave");
    // It is for all who write so, and not only for those of Taiwan
    assert_eq!(close(r#"{"close":{"zh-TW":"離開"}}"#, "zh-HK"), "離開");
    assert_eq!(close(r#"{"close":{"zh-TW":"離開"}}"#, "zh-CN"), "关闭");
}

#[test]
fn the_page_can_go_on_in_another_language() {
    let texts = of("{}", "en-US");
    let tell = |language: &str| texts.go_on_in(language.to_owned().try_into().unwrap());
    assert!(!tell(""));
    assert!(tell("ja"));
    assert!(!tell("ja"));
    assert_eq!(texts.say(Text::Quit), "終了");
    assert!(tell(""));
    assert_eq!(texts.say(Text::Quit), "Quit");
}

#[test]
#[expect(
    clippy::literal_string_with_formatting_args,
    reason = "it is what the maker of the app writes"
)]
fn names_are_put_where_the_text_wants_them() {
    let texts = of(r#"{"hide":"{app} weg"}"#, "ja");
    let app = "メモ".to_owned().try_into().unwrap();
    assert_eq!(texts.say_of(Text::Hide, &app), "メモ weg");
    assert!(
        texts
            .say_of_file(Text::Changed, "a.txt")
            .starts_with("「a.txt」")
    );
}

#[test]
fn a_text_that_is_not_there_is_refused() {
    for wrong in [r#"{"clos":"x"}"#, r#"{"close":""}"#, r#"{"close":1}"#] {
        assert!(serde_json::from_str::<Given>(wrong).is_err(), "{wrong}");
    }
}
