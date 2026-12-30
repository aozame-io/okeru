use std::process;

use super::*;

#[test]
fn only_a_word_of_the_app_leads_to_a_page() {
    let folder = env::temp_dir().join(format!("okeru-ways-{}", process::id()));
    let text = r#"{"id":"a","title":"","body":"","silent":false,"open":"/a","buttons":[{"title":"b","open":"/b"}]}"#;
    let word = keep(&folder, &serde_json::from_str(text).unwrap()).unwrap();
    let page = |link: &str| page_for(&folder, link).map(|page| page.as_ref().to_owned());
    assert_eq!(page(&format!("okeru-0:{word}/")).as_deref(), Some("/a"));
    assert_eq!(page(&format!("okeru-0:{word}/0")).as_deref(), Some("/b"));
    assert_eq!(page("okeru-0:/admin/"), None);
    fs::remove_dir_all(folder).unwrap();
}

/// A package for the Store has the same (`tests/store.test.ts`).
#[test]
fn its_links_are_the_ones_of_its_package() {
    let id = "io.example.notes".to_owned().try_into().unwrap();
    assert_eq!(scheme(&id), "okeru-191c9b7775f26b2a");
}

#[test]
fn nothing_that_is_said_becomes_a_part_of_the_notification() {
    assert_eq!(
        safe("<a b=\"&\">\u{1}\n"),
        "&lt;a b=&quot;&amp;&quot;&gt;\n"
    );
}
