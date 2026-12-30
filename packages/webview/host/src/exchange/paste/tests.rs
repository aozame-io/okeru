use super::*;

#[test]
fn keys_are_pressed_once_the_app_is_surely_in_front() {
    let mut wait = Wait::new();
    let seen = [Front::Neither, Front::Target, Front::Target, Front::Neither];
    assert!(seen.iter().all(|front| wait.next(*front) == Next::Look));
    assert_eq!(wait.next(Front::Target), Next::Look);
    assert_eq!(wait.next(Front::Target), Next::Look);
    assert_eq!(wait.next(Front::Target), Next::Press);
}

#[test]
fn another_app_never_gets_it() {
    let mut wait = Wait::new();
    assert_eq!(wait.next(Front::Target), Next::Look);
    assert_eq!(wait.next(Front::Target), Next::Look);
    assert_eq!(wait.next(Front::Other), Next::End);
}

#[test]
fn it_does_not_wait_for_ever() {
    let mut wait = Wait::new();
    assert!((1..TRIES).all(|_| wait.next(Front::Neither) == Next::Look));
    assert_eq!(wait.next(Front::Neither), Next::End);
}

#[test]
fn a_terminal_gets_no_orders() {
    let line = if cfg!(windows) { "\r\n" } else { "\n" };
    assert_eq!(
        plain("a\u{1b}[201~b\u{9b}\0\u{7f}\tc\r\nd\ne\rf"),
        format!("a[201~b\tc{line}d{line}e{line}f")
    );
    assert_eq!(plain("定型文 🎉"), "定型文 🎉");
}
