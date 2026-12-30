use super::*;

#[test]
fn they_go_on_after_tasks_that_fail() {
    for _ in 0..COUNT * 2 {
        run(|| panic!("it is to fail"));
    }
    let (give, take) = channel();
    for number in 0..100 {
        let give = give.clone();
        run(move || give.send(number).unwrap());
    }
    drop(give);
    assert_eq!(take.iter().sum::<i32>(), 4950);
}
