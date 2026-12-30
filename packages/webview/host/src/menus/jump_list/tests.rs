use super::*;

#[test]
fn a_path_is_one_word() {
    assert_eq!(in_quotes(Path::new(r"C:\a b\c.txt")), r#""C:\a b\c.txt""#);
    assert_eq!(in_quotes(Path::new(r"C:\")), r#""C:\\""#);
}

#[test]
fn what_is_opened_comes_first_and_only_once() {
    let paths = |names: &[&str]| names.iter().map(PathBuf::from).collect::<Vec<_>>();
    let before = paths(&["a", "b", "c"]);
    assert_eq!(
        with(before, paths(&["c", "d"])),
        paths(&["c", "d", "a", "b"])
    );
    let many = (0..30).map(|at| PathBuf::from(at.to_string())).collect();
    assert_eq!(with(many, paths(&["a"])).len(), MOST);
}
