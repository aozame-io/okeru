use std::sync::Arc;
use std::sync::mpsc::channel;
use std::thread;

use super::*;

fn next(said: &Said) -> Vec<u8> {
    let (give, take) = channel();
    said.take(Box::new(move |bytes| give.send(bytes).unwrap()));
    take.recv().unwrap()
}

#[test]
fn what_was_said_comes_in_order_and_then_the_end() {
    let said = Said::default();
    assert!(said.push(b"a") && said.push(b"b"));
    said.end();
    assert!(!said.push(b"c") && !said.is_told());
    assert_eq!((next(&said), next(&said)), (b"ab".to_vec(), vec![]));
    assert!(said.is_told());
}

#[test]
fn one_who_waits_gets_the_next_part() {
    let said = Arc::new(Said::default());
    let (give, take) = channel();
    said.take(Box::new(move |bytes| give.send(bytes).unwrap()));
    assert!(said.push(b"a"));
    assert_eq!(take.recv().unwrap(), b"a");
}

#[test]
fn a_program_that_never_stops_is_held_up() {
    let said = Arc::new(Said::default());
    let into = Arc::clone(&said);
    let writer = thread::spawn(move || {
        let part = vec![0; 64 * 1024];
        let mut parts = 0;
        while into.push(&part) {
            parts += 1;
        }
        parts
    });
    thread::sleep(Duration::from_millis(200));
    assert_eq!(said.inside().bytes.len(), MOST);
    next(&said);
    thread::sleep(Duration::from_millis(200));
    assert_eq!(said.inside().bytes.len(), MOST);
    said.forget();
    assert_eq!(writer.join().unwrap(), 2 * MOST / (64 * 1024));
}

#[test]
fn all_is_kept_for_a_page_that_is_slow_after_the_end() {
    let said = Arc::new(Said::default());
    let all = vec![7; MOST];
    said.push(&all);
    let settles = Arc::clone(&said);
    let settling = thread::spawn(move || settles.settle());
    thread::sleep(QUIET * 2);
    assert!(!said.has_ended());
    assert_eq!(next(&said), all);
    said.push(b"late");
    settling.join().unwrap();
    assert_eq!(next(&said), b"late");
    assert_eq!(next(&said), b"");
}
