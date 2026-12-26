//! What a page asks of its window (`src/page.ts`). There are only these few things, and none of them takes a path.
use crate::files::Files;
use crate::menus::{Item, Shortcut, Tray};
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::path::Path;
use wry::http::{Request, Response, StatusCode};

pub type Answer = Response<Cow<'static, [u8]>>;

/// A file as the page knows it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Given {
    number: usize,
    name: String,
    is_folder: bool,
}
impl Given {
    pub fn new(files: &Files, path: &Path) -> Self {
        let name = path.file_name().unwrap_or_default();
        Self {
            number: files.give(path),
            name: name.to_string_lossy().into_owned(),
            is_folder: path.is_dir(),
        }
    }
}
#[derive(Deserialize)]
pub struct Kind {
    pub name: String,
    pub endings: Vec<String>,
}
#[derive(Deserialize)]
pub struct Choice {
    pub saves: bool,
    pub several: bool,
    /// A folder, and not files.
    #[serde(default)]
    pub folder: bool,
    pub name: String,
    pub kinds: Vec<Kind>,
}

#[derive(Deserialize)]
pub struct Saying {
    pub text: String,
    /// Whether there is a choice.
    pub asks: bool,
}

/// Something in a folder that the page was given.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Inside {
    pub name: String,
    #[serde(default)]
    pub is_folder: bool,
    /// Made when it is not there.
    #[serde(default)]
    pub create: bool,
    /// A folder with all that is in it.
    #[serde(default)]
    pub recursive: bool,
}

#[derive(Deserialize)]
pub struct Login {
    pub wanted: bool,
    pub hidden: bool,
}

/// What a page may ask for.
pub enum Asked {
    /// The files that the window was opened with.
    Launched,
    Read(usize),
    Write(usize),
    Choose(Choice),
    /// What is in a folder.
    List(usize),
    Within(usize, Inside),
    Remove(usize, Inside),
    /// The way from a folder to what is in it.
    Way(usize, usize),
    #[cfg(not(windows))]
    Copied,
    #[cfg(not(windows))]
    Copy(String),
    /// The page was asked whether it may be closed. `true` when it would lose something.
    Closing(bool),
    /// `alert` and `confirm`, which the web view of a Mac does not show.
    Say(Saying),
    Print,
    /// All menus of the window.
    Menu(Vec<Item>),
    /// Nothing takes it away.
    Tray(Option<Tray>),
    Shortcuts(Vec<Shortcut>),
    /// Whether the app opens when the person logs in, or that it is to.
    Login(Option<Login>),
    Show,
    Hide,
    #[cfg(target_os = "macos")]
    MayNotify,
    #[cfg(target_os = "macos")]
    AskToNotify,
    #[cfg(target_os = "macos")]
    Notify(crate::notified::Notice),
    /// The notification is not needed any more.
    #[cfg(target_os = "macos")]
    Unnotify(String),
    Close,
}
impl Asked {
    /// `name`: what comes after the place for questions in the address.
    pub fn read(name: &str, body: &[u8]) -> Option<Self> {
        let (name, number) = name.split_once('/').unwrap_or((name, ""));
        Some(match name {
            "launched" => Self::Launched,
            "read" => Self::Read(number.parse().ok()?),
            "write" => Self::Write(number.parse().ok()?),
            "choose" => Self::Choose(serde_json::from_slice(body).ok()?),
            "list" => Self::List(number.parse().ok()?),
            "within" => Self::Within(number.parse().ok()?, serde_json::from_slice(body).ok()?),
            "remove" => Self::Remove(number.parse().ok()?, serde_json::from_slice(body).ok()?),
            "way" => Self::Way(number.parse().ok()?, serde_json::from_slice(body).ok()?),
            #[cfg(not(windows))]
            "copied" => Self::Copied,
            #[cfg(not(windows))]
            "copy" => Self::Copy(String::from_utf8(body.to_vec()).ok()?),
            "say" => Self::Say(serde_json::from_slice(body).ok()?),
            #[cfg(target_os = "macos")]
            "maynotify" => Self::MayNotify,
            #[cfg(target_os = "macos")]
            "asktonotify" => Self::AskToNotify,
            #[cfg(target_os = "macos")]
            "notify" => Self::Notify(serde_json::from_slice(body).ok()?),
            #[cfg(target_os = "macos")]
            "unnotify" => Self::Unnotify(String::from_utf8(body.to_vec()).ok()?),
            "menu" => Self::Menu(serde_json::from_slice(body).ok()?),
            "tray" => Self::Tray(serde_json::from_slice(body).ok()?),
            "shortcuts" => Self::Shortcuts(serde_json::from_slice(body).ok()?),
            "login" => Self::Login(serde_json::from_slice(body).ok()?),
            "show" => Self::Show,
            "hide" => Self::Hide,
            "print" => Self::Print,
            "close" => Self::Close,
            "closing" => Self::Closing(serde_json::from_slice(body).ok()?),
            _ => return None,
        })
    }
}

pub fn answer(status: StatusCode, kind: &str, body: Vec<u8>) -> Answer {
    let mut answer = Response::new(Cow::Owned(body));
    *answer.status_mut() = status;
    if let Ok(kind) = kind.parse() {
        answer.headers_mut().insert("content-type", kind);
    }
    answer
}
pub fn json(value: &impl Serialize) -> Answer {
    match serde_json::to_vec(value) {
        Ok(body) => answer(StatusCode::OK, "application/json", body),
        Err(error) => failed(&error.into()),
    }
}
pub fn failed(error: &std::io::Error) -> Answer {
    let status = match error.kind() {
        std::io::ErrorKind::NotFound => StatusCode::NOT_FOUND,
        std::io::ErrorKind::PermissionDenied => StatusCode::FORBIDDEN,
        // A file where a folder was asked for, or the other way round
        std::io::ErrorKind::NotADirectory | std::io::ErrorKind::IsADirectory => {
            StatusCode::CONFLICT
        }
        std::io::ErrorKind::DirectoryNotEmpty => StatusCode::UNPROCESSABLE_ENTITY,
        std::io::ErrorKind::InvalidInput => StatusCode::BAD_REQUEST,
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    answer(status, "text/plain", error.to_string().into_bytes())
}

/// The header with the word that only the page itself was given. A frame of another site in the page does not know it.
const PASS: &str = "x-okeru";
pub fn is_from_page(request: &Request<Vec<u8>>, pass: &str) -> bool {
    let given = request.headers().get(PASS);
    given.is_some_and(|given| given.as_bytes() == pass.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_few_questions_are_known() {
        assert!(matches!(Asked::read("read/3", b""), Some(Asked::Read(3))));
        assert!(matches!(
            Asked::read("closing", b"true"),
            Some(Asked::Closing(true))
        ));
        for unknown in ["", "read", "read/../a", "read/-1", "run", "choose"] {
            assert!(Asked::read(unknown, b"").is_none(), "{unknown}");
        }
    }

    #[test]
    fn a_question_without_the_word_is_not_from_the_page() {
        let with = |word: &str| Request::builder().header(PASS, word).body(vec![]).unwrap();
        assert!(is_from_page(&with("abc"), "abc"));
        assert!(!is_from_page(&with("abd"), "abc"));
        assert!(!is_from_page(&Request::new(vec![]), "abc"));
    }
}
