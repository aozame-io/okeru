//! What the window answers with.
use std::borrow::Cow;
use std::io;
use std::io::ErrorKind;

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
pub fn failed(error: &io::Error) -> Answer {
    let status = match error.kind() {
        ErrorKind::NotFound => StatusCode::NOT_FOUND,
        ErrorKind::PermissionDenied => StatusCode::FORBIDDEN,
        // A file where a folder was asked for, or the other way round
        ErrorKind::NotADirectory | ErrorKind::IsADirectory => StatusCode::CONFLICT,
        // The file is not as the page knows it, or the person has pressed Cancel
        ErrorKind::ResourceBusy | ErrorKind::Interrupted => StatusCode::PRECONDITION_FAILED,
        ErrorKind::DirectoryNotEmpty | ErrorKind::AlreadyExists => StatusCode::UNPROCESSABLE_ENTITY,
        // This computer has nothing that could do it
        ErrorKind::Unsupported => StatusCode::NOT_IMPLEMENTED,
        ErrorKind::InvalidInput => StatusCode::BAD_REQUEST,
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    answer(status, "text/plain", error.to_string().into_bytes())
}

pub fn empty(status: StatusCode) -> Answer {
    answer(status, "text/plain", vec![])
}

pub fn done(what: io::Result<()>) -> Answer {
    what.map_or_else(|error| failed(&error), |()| empty(StatusCode::OK))
}

pub fn said<T: Serialize>(what: io::Result<T>) -> Answer {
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
