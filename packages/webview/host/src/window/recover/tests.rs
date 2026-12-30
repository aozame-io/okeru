use super::health::WITHIN;
use super::*;

#[test]
fn a_page_that_crashes_again_and_again_is_left_alone() {
    let mut health = Health::default();
    let now = Instant::now();
    assert!(health.crashed(now));
    assert!(health.crashed(now + WITHIN / 2));
    assert!(!health.crashed(now + WITHIN / 2));
    // Long after the others
    assert!(health.crashed(now + WITHIN * 2));
}

#[test]
fn the_person_is_asked_only_when_the_page_stays_silent() {
    let mut health = Health::default();
    let turn = health.suspect().unwrap();
    assert_eq!(health.suspect(), None);
    assert_eq!(health.look(turn, true), Look::Again);
    assert_eq!(health.look(turn, true), Look::Again);
    assert_eq!(health.look(turn, false), Look::Again);
    assert_eq!(health.look(turn, false), Look::Ask);
    assert_eq!(health.suspect(), None);

    let mut health = Health::default();
    let turn = health.suspect().unwrap();
    health.silent = None;
    assert_eq!(health.look(turn, false), Look::Nothing);
    let next = health.suspect().unwrap();
    assert_eq!(health.look(turn, false), Look::Nothing);
    assert_eq!(health.look(next, false), Look::Again);
}

#[test]
fn only_the_next_page_is_told_why() {
    let reloaded = Reloaded::default();
    reloaded.page_begins();
    assert_eq!(reloaded.why(), None);
    reloaded.next(Why::Frozen);
    assert_eq!(reloaded.why(), None);
    reloaded.page_begins();
    assert_eq!(reloaded.why(), Some(Why::Frozen));
    assert_eq!(reloaded.why(), Some(Why::Frozen));
    reloaded.page_begins();
    assert_eq!(reloaded.why(), None);
}
