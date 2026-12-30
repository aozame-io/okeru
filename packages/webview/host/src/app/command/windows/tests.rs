use super::*;

#[test]
fn only_its_own_folder_comes_and_goes() {
    let before = r"%USERPROFILE%\bin;C:\Other App\bin;";
    let after = with(before, r"C:\a\bin");
    assert_eq!(after, r"%USERPROFILE%\bin;C:\Other App\bin;C:\a\bin");
    assert!(has(&after, r"c:\A\bin\") && !has(&after, r"C:\a"));
    assert_eq!(without(&after, r"C:\A\bin"), before.trim_end_matches(';'));
    assert_eq!(with("", r"C:\a\bin"), r"C:\a\bin");
    assert_eq!(without(r"C:\a\bin", r"C:\a\bin"), "");
    folder_of(Path::new(r"C:\a;b\bin\notes")).unwrap_err();
    let folder = folder_of(Path::new(r"\\?\C:\a b\bin\notes"));
    assert_eq!(folder.unwrap(), r"C:\a b\bin");
}
