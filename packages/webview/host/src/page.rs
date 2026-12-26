//! The folder with the built web app, as the page asks for it.
use std::path::{Component, Path, PathBuf};
use std::{fs, io};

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
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "pdf" => "application/pdf",
        _ => "application/octet-stream",
    }
}
/// `%E3%81%82` is `あ`.
fn plain(text: &str) -> Option<String> {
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

impl Page {
    pub fn new(folder: PathBuf) -> Self {
        Self { folder }
    }
    /// The file at that address, and what kind it is. Nothing outside of the folder has one.
    pub fn read(&self, address: &str) -> io::Result<(Vec<u8>, &'static str)> {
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
        let path = tried
            .into_iter()
            .find(|path| path.is_file())
            .ok_or_else(missing)?;
        Ok((fs::read(&path)?, kind(&path)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_what_is_in_the_folder_is_shown() {
        let folder =
            std::env::temp_dir().join(format!("okeru-webview-page-{}", std::process::id()));
        fs::create_dir_all(folder.join("in")).unwrap();
        fs::write(folder.join("index.html"), "start").unwrap();
        fs::write(folder.join("in/あ.js"), "code").unwrap();
        let page = Page::new(folder.join("in"));
        assert_eq!(
            page.read("/%E3%81%82.js").unwrap(),
            (b"code".to_vec(), "text/javascript; charset=utf-8")
        );
        for outside in [
            "/../index.html",
            "/%2e%2e/index.html",
            "//etc/passwd",
            "/%zz",
            "/none.js",
        ] {
            assert!(page.read(outside).is_err(), "{outside}");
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
            assert_eq!(page.read(address).unwrap().0, text.as_bytes(), "{address}");
        }
        fs::remove_dir_all(folder).unwrap();
    }
}
