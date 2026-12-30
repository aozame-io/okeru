use serde_json::json;

use super::*;
use crate::files::Files;

pub(super) fn read(words: &[&str]) -> Launch {
    Launch::read(words.iter().map(OsString::from))
}

#[test]
fn a_link_brings_no_files_with_it() {
    let with = read(&["--link", "notes:a", "/etc/passwd", "--hidden"]);
    assert_eq!(with.links, ["notes:a"]);
    assert!(with.paths.is_empty() && !with.is_hidden);
    assert!(read(&["--link"]).is_plain());
    // Only as the first word, where the system has it
    let files = read(&["/a.txt", "--link", "--hidden"]);
    assert_eq!(files.paths.len(), 2);
    assert!(files.links.is_empty() && files.is_hidden);
}

#[test]
fn an_entry_of_a_menu_is_told_from_the_files() {
    let launch = read(&["--hidden", "--open=/new?a=b", "--file-menu=1", "a.txt"]);
    assert!(launch.is_hidden);
    assert_eq!(launch.open.as_deref(), Some("/new?a=b"));
    assert_eq!(launch.menu, Some(1));
    assert_eq!(launch.paths, [path::absolute("a.txt").unwrap()]);
    let with = read(&["--link", "notes:a", "--open=/new", "--file-menu=1"]);
    assert!(with.open.is_none() && with.menu.is_none());
}

#[test]
fn a_link_is_only_a_text_in_the_address_of_its_page() {
    let all = json!([
        { "scheme": "notes", "page": "/open?link=%s&again=%s" },
        { "scheme": "web+notes", "page": "/#%s" }
    ]);
    let all: Vec<Links> = serde_json::from_value(all).unwrap();
    let page = |link: &str| page_for_link(&all, link);
    assert_eq!(
        page("notes://a?b=%s&c#\"メ").unwrap(),
        "/open?link=notes%3A%2F%2Fa%3Fb%3D%25s%26c%23%22%E3%83%A1&again=%s"
    );
    assert_eq!(page("WEB+Notes:x").unwrap(), "/#WEB%2BNotes%3Ax");
    for wrong in ["", "notes", "note:a", "https://a", "notes:a\nb", " notes:a"] {
        assert!(page(wrong).is_none(), "{wrong}");
    }
    assert!(page(&format!("notes:{}", "a".repeat(LONGEST))).is_none());
    let elsewhere = json!({ "scheme": "notes", "page": "https://a/%s" });
    assert!(serde_json::from_value::<Links>(elsewhere).is_err());
}

#[test]
fn a_file_goes_to_the_page_for_its_kind() {
    let kinds = json!([
        { "type": "a/b", "endings": ["txt", "tar.gz"], "page": "/open" },
        { "type": "a/c", "endings": ["md"] }
    ]);
    let kinds: Vec<Kind> = serde_json::from_value(kinds).unwrap();
    for (name, page) in [
        ("/a/b.TXT", "/open"),
        ("/a/b.tar.gz", "/open"),
        ("/a/b.gz", "/"),
        ("/a/txt", "/"),
        ("/a/b.md", "/"),
    ] {
        assert_eq!(page_for_file(&kinds, Path::new(name)), page, "{name}");
    }
}

#[test]
fn a_launch_is_taken_once_and_again_when_the_page_is_loaded_again() {
    let launches = Launches::default();
    let add = |page: &str| {
        let begin = Begin::at(page.to_owned());
        launches.add(Launched::new(&Files::default(), begin));
    };
    let take = |is_new| {
        let all = launches.take(is_new).into_iter();
        all.map(|launched| launched.target).collect::<Vec<_>>()
    };
    let none: [String; 0] = [];
    assert_eq!(take(true), none);
    add("/a");
    assert_eq!(take(true), ["/a"]);
    assert_eq!(take(false), none);
    add("/b");
    add("/c");
    assert_eq!(take(false), ["/b", "/c"]);
    assert_eq!(take(true), ["/c"]);
    add("/d");
    assert_eq!(take(true), ["/c", "/d"]);
}
