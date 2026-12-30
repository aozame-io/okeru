//! What the window answers with.
use std::borrow::Cow;

use serde::Serialize;
use wry::http::{HeaderValue, Response, StatusCode};

pub type Answer = Response<Cow<'static, [u8]>>;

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
#[expect(
    clippy::wildcard_enum_match_arm,
    reason = "the system has dozens, and the page tells only these apart"
)]
pub fn failed(error: &std::io::Error) -> Answer {
    let status = match error.kind() {
        std::io::ErrorKind::NotFound => StatusCode::NOT_FOUND,
        std::io::ErrorKind::PermissionDenied => StatusCode::FORBIDDEN,
        // A file where a folder was asked for, or the other way round
        std::io::ErrorKind::NotADirectory | std::io::ErrorKind::IsADirectory => {
            StatusCode::CONFLICT
        }
        // The file is not as the page knows it, or the person has pressed Cancel
        std::io::ErrorKind::ResourceBusy | std::io::ErrorKind::Interrupted => {
            StatusCode::PRECONDITION_FAILED
        }
        std::io::ErrorKind::DirectoryNotEmpty | std::io::ErrorKind::AlreadyExists => {
            StatusCode::UNPROCESSABLE_ENTITY
        }
        // This computer has nothing that could do it
        std::io::ErrorKind::Unsupported => StatusCode::NOT_IMPLEMENTED,
        std::io::ErrorKind::InvalidInput => StatusCode::BAD_REQUEST,
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    answer(status, "text/plain", error.to_string().into_bytes())
}

pub fn empty(status: StatusCode) -> Answer {
    answer(status, "text/plain", vec![])
}
pub fn done(what: std::io::Result<()>) -> Answer {
    what.map_or_else(|error| failed(&error), |()| empty(StatusCode::OK))
}
pub fn said<T: Serialize>(what: std::io::Result<T>) -> Answer {
    match what {
        Ok(what) => json(&what),
        Err(error) => failed(&error),
    }
}

/// Whoever may not ask. A frame can show this, too, and it would be a page of the app without the policy that all others have.
pub fn refused(status: StatusCode) -> Answer {
    let mut answer = empty(status);
    answer.headers_mut().insert(
        "content-security-policy",
        HeaderValue::from_static("default-src 'none'; sandbox"),
    );
    answer
}
