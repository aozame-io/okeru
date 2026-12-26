//! What a page asks of its window (`src/page.ts`). There are only these few things, and none of them takes a path.
use crate::files::Files;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::path::Path;
use wry::http::{Request, Response, StatusCode};

pub type Answer = Response<Cow<'static, [u8]>>;

/// A file as the page knows it.
#[derive(Serialize)]
pub struct Given {
    number: usize,
    name: String,
}
impl Given {
    pub fn new(files: &Files, path: &Path) -> Self {
        let name = path.file_name().unwrap_or_default();
        Self {
            number: files.give(path),
            name: name.to_string_lossy().into_owned(),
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
    pub name: String,
    pub kinds: Vec<Kind>,
}

#[derive(Deserialize)]
pub struct Saying {
    pub text: String,
    /// Whether there is a choice.
    pub asks: bool,
}

/// What a page may ask for.
pub enum Asked {
    /// The files that the window was opened with.
    Launched,
    Read(usize),
    Write(usize),
    Choose(Choice),
    /// The page was asked whether it may be closed. `true` when it would lose something.
    Closing(bool),
    /// `alert` and `confirm`, which the web view of a Mac does not show.
    Say(Saying),
    Print,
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
            "say" => Self::Say(serde_json::from_slice(body).ok()?),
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
