//! The folder with the built web app, as the page asks for it.
use std::fs;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::{Component, Path, PathBuf};

/// How much of a video or a sound is given at once, in bytes. The web view of Windows asks for all from a place on, and the answer has
/// to be in memory as a whole. It plays what it got, and asks for what comes after.
const AT_ONCE: u64 = 4 << 20;

pub struct Page {
    folder: PathBuf,
}

/// What a web view has to know of a file to use it.
fn kind(path: &Path) -> &'static str {
    let ending = path.extension().and_then(|ending| ending.to_str());
    match ending.unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "map" => "application/json",
        "webmanifest" => "application/manifest+json",
        "txt" => "text/plain; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ttf" => "font/ttf",
        "wasm" => "application/wasm",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "pdf" => "application/pdf",
        _ => "application/octet-stream",
    }
}
/// `%E3%81%82` is `あ`.
pub fn plain(text: &str) -> Option<String> {
    let mut all = vec![];
    let mut rest = text.as_bytes();
    while let [first, after @ ..] = rest {
        if *first == b'%' {
            let two = std::str::from_utf8(after.get(..2)?).ok()?;
            all.push(u8::from_str_radix(two, 16).ok()?);
            rest = &after[2..];
        } else {
            all.push(*first);
            rest = after;
        }
    }
    String::from_utf8(all).ok()
}

pub struct Part {
    pub bytes: Vec<u8>,
    pub kind: &'static str,
    /// Where it begins, when a part was asked for.
    pub from: Option<u64>,
    /// How long the whole file is.
    pub whole: u64,
}
/// `bytes=0-99`, `bytes=100-` or `bytes=-50`, as where it begins and how long it is. Nothing for what is to be answered with the
/// whole file: several parts, or something else. A part beyond the end has no length.
fn part_of(range: &str, whole: u64) -> Option<(u64, u64)> {
    let (from, last) = range.strip_prefix("bytes=")?.split_once('-')?;
    if from.is_empty() {
        let length = last.parse::<u64>().ok()?.min(whole);
        return Some((whole - length, length));
    }
    let from = from.parse::<u64>().ok()?;
    let end = match last {
        "" => whole,
        last => last.parse::<u64>().ok()?.saturating_add(1).min(whole),
    };
    Some((from, end.saturating_sub(from)))
}

impl Page {
    pub fn new(folder: PathBuf) -> Self {
        Self { folder }
    }
    /// The file at that address, or a part of it. Nothing outside of the folder has one.
    pub fn read(&self, address: &str, range: Option<&str>) -> io::Result<Part> {
        let path = self.path(address)?;
        let mut file = fs::File::open(&path)?;
        let whole = file.metadata()?.len();
        let asked = range.and_then(|range| part_of(range, whole));
        let kind = kind(&path);
        let is_played = kind.starts_with("video/") || kind.starts_with("audio/");
        let (from, length) = match asked {
            // Who says where it ends gets all of it
            Some((from, length))
                if is_played && range.is_some_and(|range| range.ends_with('-')) =>
            {
                let most = std::env::var("OKERU_CAP")
                    .ok()
                    .and_then(|most| most.parse().ok());
                eprintln!("READ {address} {from}");
                (from, length.min(most.unwrap_or(AT_ONCE)))
            }
            asked => asked.unwrap_or((0, whole)),
        };
        if from > 0 {
            file.seek(SeekFrom::Start(from))?;
        }
        let mut bytes = Vec::with_capacity(usize::try_from(length).unwrap_or_default());
        file.take(length).read_to_end(&mut bytes)?;
        Ok(Part {
            bytes,
            kind,
            from: asked.map(|(from, _)| from),
            whole,
        })
    }
    fn path(&self, address: &str) -> io::Result<PathBuf> {
        let missing = || io::Error::from(io::ErrorKind::NotFound);
        let name = plain(address).ok_or_else(missing)?;
        let name = name.trim_start_matches('/');
        let inside = Path::new(if name.is_empty() { "index.html" } else { name });
        let mut parts = inside.components();
        if !parts.all(|part| matches!(part, Component::Normal(_))) {
            return Err(missing());
        }
        let path = self.folder.join(inside);
        // As hosts of web pages do it: `about` is `about.html` or `about/index.html`, and an app that has its addresses only in its
        // own code (`/items/3`) begins with its first page. A file that is missing stays missing
        let tried = if path.is_dir() {
            vec![path.join("index.html")]
        } else if path.extension().is_some() {
            vec![path]
        } else {
            let named = path.with_extension("html");
            vec![path, named, self.folder.join("index.html")]
        };
        let mut tried = tried.into_iter();
        tried.find(|path| path.is_file()).ok_or_else(missing)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let folder =
            std::env::temp_dir().join(format!("okeru-webview-{name}-{}", std::process::id()));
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
}
