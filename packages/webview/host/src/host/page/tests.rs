use std::{env, process};

use super::*;

fn folder(name: &str) -> PathBuf {
    let folder = env::temp_dir().join(format!("okeru-webview-{name}-{}", process::id()));
    fs::create_dir_all(folder.join("in")).unwrap();
    folder
}

#[test]
fn only_what_is_in_the_folder_is_shown() {
    let folder = folder("page");
    fs::write(folder.join("index.html"), "start").unwrap();
    fs::write(folder.join("in/あ.js"), "code").unwrap();
    let page = Page::new(folder.join("in"));
    let code = page.read("/%E3%81%82.js", None).unwrap();
    assert_eq!(code.bytes, b"code");
    assert_eq!(code.kind, "text/javascript; charset=utf-8");
    for outside in [
        "/../index.html",
        "/%2e%2e/index.html",
        "//etc/passwd",
        "/%zz",
        "/none.js",
    ] {
        assert!(page.read(outside, None).is_err(), "{outside}");
    }
    fs::write(folder.join("about.html"), "about").unwrap();
    fs::write(folder.join("in/index.html"), "inner").unwrap();
    let page = Page::new(folder.clone());
    for (address, text) in [
        ("/", "start"),
        ("/about", "about"),
        ("/in/", "inner"),
        ("/items/3", "start"),
    ] {
        assert_eq!(page.read(address, None).unwrap().bytes, text.as_bytes());
    }
    fs::remove_dir_all(folder).unwrap();
}

#[test]
fn a_part_of_a_file_is_read() {
    let folder = folder("part");
    fs::write(folder.join("a.mp4"), "0123456789").unwrap();
    let page = Page::new(folder.clone());
    for (range, from, text) in [
        (None, None, "0123456789"),
        (Some("bytes=2-4"), Some(2), "234"),
        (Some("bytes=7-"), Some(7), "789"),
        (Some("bytes=-3"), Some(7), "789"),
        (Some("bytes=-99"), Some(0), "0123456789"),
        (Some("bytes=8-99"), Some(8), "89"),
        (Some("bytes=5-2"), Some(5), ""),
        (Some("bytes=10-"), Some(10), ""),
        (Some("bytes=99999999999999999999-"), None, "0123456789"),
        (Some("bytes=0-1,4-5"), None, "0123456789"),
        (Some("lines=0-1"), None, "0123456789"),
    ] {
        let part = page.read("/a.mp4", range).unwrap();
        assert_eq!((part.from, part.whole), (from, 10), "{range:?}");
        assert_eq!(part.bytes, text.as_bytes(), "{range:?}");
    }
    fs::remove_dir_all(folder).unwrap();
}

#[test]
fn what_is_played_is_not_read_to_its_end() {
    let folder = folder("played");
    let whole = AT_ONCE + 10;
    for name in ["a.mp4", "a.pdf"] {
        let file = fs::File::create(folder.join(name)).unwrap();
        file.set_len(whole).unwrap();
    }
    let page = Page::new(folder.clone());
    let all = format!("bytes=0-{}", whole - 1);
    for (address, range, length) in [
        ("/a.mp4", Some("bytes=0-"), AT_ONCE),
        ("/a.mp4", Some("bytes=20-"), whole - 20),
        ("/a.mp4", Some(all.as_str()), whole),
        ("/a.mp4", None, whole),
        ("/a.pdf", Some("bytes=0-"), whole),
    ] {
        let part = page.read(address, range).unwrap();
        assert_eq!(
            (part.bytes.len() as u64, part.whole),
            (length, whole),
            "{address} {range:?}"
        );
    }
    fs::remove_dir_all(folder).unwrap();
}
