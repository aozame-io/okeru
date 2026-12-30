//! What a page asks of its window (`src/page.ts`). There are only these few things, and none of them takes a path.
use crate::files::{FileNumber, Files};
use crate::menus::{Item, Shortcut, Tray};
#[cfg(target_os = "macos")]
use crate::names::NoticeId;
use crate::names::{Ending, EntryName, KindName, PageAddress, Said, Suggested};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::collections::VecDeque;
use std::hash::{BuildHasher, Hasher, RandomState};
use std::path::Path;
use std::sync::{Mutex, MutexGuard, PoisonError};
use wry::http::{HeaderValue, Request, Response, StatusCode};

pub type Answer = Response<Cow<'static, [u8]>>;

/// A file as the page knows it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Given {
    number: FileNumber,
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
    pub name: KindName,
    pub endings: Vec<Ending>,
}
#[derive(Deserialize)]
pub struct Choice {
    pub saves: bool,
    pub several: bool,
    /// A folder, and not files.
    #[serde(default)]
    pub folder: bool,
    pub name: Suggested,
    pub kinds: Vec<Kind>,
}

#[derive(Deserialize)]
pub struct Saying {
    pub text: Said,
    /// Whether there is a choice.
    pub asks: bool,
}

/// Something in a folder that the page was given.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Inside {
    pub name: EntryName,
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

/// As the web view of Windows would say it of a link: a page of the app gets a window, and the browser opens all others.
#[derive(Deserialize)]
pub struct Visit {
    pub address: PageAddress,
}

/// What a page may ask for.
pub enum Asked {
    /// The files that the window was opened with.
    Launched,
    Read(FileNumber),
    Write(FileNumber),
    Choose(Choice),
    /// What is in a folder.
    List(FileNumber),
    Within(FileNumber, Inside),
    Remove(FileNumber, Inside),
    /// The way from a folder to what is in it.
    Way(FileNumber, FileNumber),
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
    Visit(Visit),
    #[cfg(target_os = "macos")]
    MayNotify,
    #[cfg(target_os = "macos")]
    AskToNotify,
    #[cfg(target_os = "macos")]
    Notify(crate::notified::Notice),
    /// The notification is not needed any more.
    #[cfg(target_os = "macos")]
    Unnotify(NoticeId),
    Close,
}
impl Asked {
    /// `name`: what comes after the place for questions in the address. What is wrong is for whoever wrote the page.
    pub fn read(name: &str, body: &[u8]) -> Result<Self, String> {
        let (name, number) = name.split_once('/').unwrap_or((name, ""));
        Ok(match name {
            "launched" => Self::Launched,
            "read" => Self::Read(number.parse()?),
            "write" => Self::Write(number.parse()?),
            "choose" => Self::Choose(said(body)?),
            "list" => Self::List(number.parse()?),
            "within" => Self::Within(number.parse()?, said(body)?),
            "remove" => Self::Remove(number.parse()?, said(body)?),
            "way" => Self::Way(number.parse()?, said(body)?),
            #[cfg(not(windows))]
            "copied" => Self::Copied,
            #[cfg(not(windows))]
            "copy" => Self::Copy(text(body)?),
            "say" => Self::Say(said(body)?),
            #[cfg(target_os = "macos")]
            "maynotify" => Self::MayNotify,
            #[cfg(target_os = "macos")]
            "asktonotify" => Self::AskToNotify,
            #[cfg(target_os = "macos")]
            "notify" => Self::Notify(said(body)?),
            #[cfg(target_os = "macos")]
            "unnotify" => Self::Unnotify(text(body)?.try_into()?),
            "menu" => Self::Menu(said(body)?),
            "tray" => Self::Tray(said(body)?),
            "shortcuts" => Self::Shortcuts(said(body)?),
            "login" => Self::Login(said(body)?),
            "show" => Self::Show,
            "hide" => Self::Hide,
            "visit" => Self::Visit(said(body)?),
            "print" => Self::Print,
            "close" => Self::Close,
            "closing" => Self::Closing(said(body)?),
            _ => return Err("there is no such question".into()),
        })
    }
}
fn said<T: DeserializeOwned>(body: &[u8]) -> Result<T, String> {
    serde_json::from_slice(body).map_err(|error| error.to_string())
}
#[cfg(not(windows))]
fn text(body: &[u8]) -> Result<String, String> {
    String::from_utf8(body.to_vec()).map_err(|error| error.to_string())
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

/// The word that only the page itself was given. A frame of another site in the page does not know it.
pub struct Pass(String);
impl Pass {
    /// Another one for each window. Nobody can guess it: `RandomState` begins with numbers from the system.
    pub fn new() -> Self {
        let some = || RandomState::new().build_hasher().finish();
        Self(format!("{:016x}{:016x}", some(), some()))
    }
    /// For the page.
    pub fn word(&self) -> &str {
        &self.0
    }
    pub fn is_with(&self, request: &Request<Vec<u8>>) -> bool {
        let given = request.headers().get(PASS);
        given.is_some_and(|given| given.as_bytes() == self.0.as_bytes())
    }
}
/// The header that has it.
const PASS: &str = "x-okeru";

/// What a page has asked last, and what it was told, for it asks once more when the answer has not come.
#[derive(Default)]
pub struct Once(Mutex<VecDeque<(HeaderValue, Option<Answer>)>>);
impl Once {
    /// How many are kept: far more than there are in the moment after which the page asks again.
    const LAST: usize = 500;
    /// How long an answer may be that is kept.
    const SHORT: usize = 1000;
    fn number(request: &Request<Vec<u8>>) -> Option<&HeaderValue> {
        request.headers().get("x-okeru-number")
    }
    fn last(&self) -> MutexGuard<'_, VecDeque<(HeaderValue, Option<Answer>)>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
    /// What to say to a question that has been here before. The window does it again only when it just looks something up.
    pub fn again(&self, name: &str, request: &Request<Vec<u8>>) -> Option<Answer> {
        let number = Self::number(request)?;
        let mut last = self.last();
        if let Some((_, kept)) = last.iter().find(|(known, _)| known == number) {
            let unknown = || {
                let why = "it is not known whether this was done";
                answer(StatusCode::TOO_EARLY, "text/plain", why.into())
            };
            return kept.clone().or_else(|| (!only_looks(name)).then(unknown));
        }
        if last.len() == Self::LAST {
            last.pop_front();
        }
        last.push_back((number.clone(), None));
        None
    }
    pub fn keep(&self, request: &Request<Vec<u8>>, answer: &Answer) {
        if answer.body().len() > Self::SHORT {
            return;
        }
        let mut last = self.last();
        let own = last
            .iter_mut()
            .rev()
            .find(|(known, _)| Some(known) == Self::number(request));
        if let Some((_, kept)) = own {
            *kept = Some(answer.clone());
        }
    }
}
/// Whether the window can do this twice.
fn only_looks(name: &str) -> bool {
    let (name, _) = name.split_once('/').unwrap_or((name, ""));
    matches!(name, "launched" | "read" | "list" | "way")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_question_is_heard_once() {
        let with = |number: &str| {
            let request = Request::builder().header("x-okeru-number", number);
            request.body(vec![]).unwrap()
        };
        let once = Once::default();
        let told = |name: &str, number: &str| {
            let answer = once.again(name, &with(number))?;
            Some((answer.status().as_u16(), answer.body().to_vec()))
        };
        let is_ok = |body| answer(StatusCode::OK, "text/plain", body);
        assert_eq!(told("write/3", "1-1"), None);
        assert_eq!(told("write/3", "1-2"), None);
        assert_eq!(told("write/3", "1-1").unwrap().0, 425);
        once.keep(&with("1-1"), &is_ok(vec![1]));
        assert_eq!(told("write/3", "1-1"), Some((200, vec![1])));
        once.keep(&with("1-2"), &is_ok(vec![1; 2000]));
        assert_eq!(told("write/3", "1-2").unwrap().0, 425);
        assert_eq!(told("read/3", "1-2"), None);
        assert!(once.again("write/3", &Request::new(vec![])).is_none());
    }

    #[test]
    fn only_the_few_questions_are_known() {
        assert!(
            matches!(Asked::read("read/3", b""), Ok(Asked::Read(number)) if Ok(number) == "3".parse())
        );
        assert!(matches!(
            Asked::read("closing", b"true"),
            Ok(Asked::Closing(true))
        ));
        for unknown in ["", "read", "read/../a", "read/-1", "run", "choose"] {
            assert!(Asked::read(unknown, b"").is_err(), "{unknown}");
        }
    }

    #[test]
    fn a_question_without_the_word_is_not_from_the_page() {
        let with = |word: &str| Request::builder().header(PASS, word).body(vec![]).unwrap();
        let pass = Pass::new();
        assert!(pass.is_with(&with(pass.word())));
        assert!(!pass.is_with(&with(Pass::new().word())));
        assert!(!pass.is_with(&Request::new(vec![])));
    }
}
