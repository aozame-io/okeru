//! The folder with the built web app, as the page asks for it.
use std::io::{Read as _, Seek as _, SeekFrom};
use std::path::{Component, Path, PathBuf};
use std::{fs, io, str};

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
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "m4a" => "audio/mp4",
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
            let (two, next) = after.split_at_checked(2)?;
            let two = str::from_utf8(two).ok()?;
            all.push(u8::from_str_radix(two, 16).ok()?);
            rest = next;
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
                (from, length.min(AT_ONCE))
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
mod tests;
