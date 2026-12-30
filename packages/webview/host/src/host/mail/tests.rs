use std::sync::Arc;

use wry::http::StatusCode;

use super::*;

type Said = Arc<Mutex<Vec<StatusCode>>>;

fn put(mail: &Mail, text: &str, said: &Said) -> u64 {
    let said = Arc::clone(said);
    mail.put(text.to_owned().try_into().unwrap(), vec![], move |answer| {
        locked(&said).push(answer.status());
    })
}

#[test]
fn whoever_sent_it_is_told_only_when_it_is_there() {
    let (mail, said) = (Mail::default(), Said::default());
    put(&mail, "\"a\"", &said);
    put(&mail, "\"b\"", &said);
    let first = mail.hand().unwrap();
    assert_eq!(first.text, "\"a\"");
    assert!(locked(&said).is_empty());
    // The page was loaded again, and has not kept it
    assert_eq!(mail.hand().unwrap().number, first.number);
    mail.done(first.number, None);
    let second = mail.hand().unwrap();
    assert_eq!(second.text, "\"b\"");
    let why = "no room".to_owned().try_into().unwrap();
    mail.done(second.number, Some(why));
    assert!(mail.hand().is_none());
    assert_eq!(
        *locked(&said),
        [StatusCode::OK, StatusCode::INTERNAL_SERVER_ERROR]
    );
}

#[test]
fn what_nobody_takes_goes_back() {
    let (mail, said) = (Mail::default(), Said::default());
    let number = put(&mail, "1", &said);
    mail.hand();
    // The page is at it, and may take its time
    mail.late(number);
    assert!(locked(&said).is_empty());
    mail.refuse();
    assert_eq!(*locked(&said), [StatusCode::NOT_FOUND]);
    let number = put(&mail, "2", &said);
    mail.late(number);
    assert!(mail.hand().is_none());
    assert_eq!(locked(&said).len(), 2);
}
