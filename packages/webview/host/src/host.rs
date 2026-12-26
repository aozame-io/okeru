//! What the windows answer to their pages.
use crate::asked::{Answer, Asked, Given, answer, failed, is_from_page, json};
use crate::files::Files;
use crate::page::Page;
use crate::window::News;
use std::collections::HashMap;
use std::hash::{BuildHasher, Hasher, RandomState};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use tao::event_loop::EventLoopProxy;
use tao::window::WindowId;
use wry::RequestAsyncResponder;
use wry::http::{HeaderValue, Request, StatusCode};

const QUESTIONS: &str = "/~okeru/";

/// A word that nobody can guess: `RandomState` begins with numbers from the system.
pub fn pass() -> String {
    let some = || RandomState::new().build_hasher().finish();
    format!("{:016x}{:016x}", some(), some())
}

/// What a window answers to its page.
pub struct Host {
    pub id: WindowId,
    pub page: Arc<Page>,
    pub files: Arc<Files>,
    pub launched: Option<PathBuf>,
    pub pass: String,
    pub news: EventLoopProxy<News>,
}
impl Host {
    fn answer(self: &Arc<Self>, request: Request<Vec<u8>>, responder: RequestAsyncResponder) {
        let host = self.clone();
        // A large file must not hold the windows up
        crate::workers::run(move || {
            if let Some((answer, responder)) = host.now(&request, responder) {
                responder.respond(answer);
            }
        });
    }
    /// Nothing when the first thread will answer.
    fn now(
        &self,
        request: &Request<Vec<u8>>,
        responder: RequestAsyncResponder,
    ) -> Option<(Answer, RequestAsyncResponder)> {
        let path = request.uri().path();
        let Some(name) = path.strip_prefix(QUESTIONS) else {
            return Some((self.file(path, request), responder));
        };
        let empty = |status| answer(status, "text/plain", vec![]);
        if !is_from_page(request, &self.pass) {
            return Some((empty(StatusCode::FORBIDDEN), responder));
        }
        let answer = match Asked::read(name, request.body()) {
            None => empty(StatusCode::BAD_REQUEST),
            Some(Asked::Launched) => {
                let given = self.launched.iter();
                let given: Vec<_> = given.map(|path| Given::new(&self.files, path)).collect();
                json(&given)
            }
            Some(Asked::Read(number)) => match self.files.read(number) {
                Ok((body, at)) => {
                    let mut answer = answer(StatusCode::OK, "application/octet-stream", body);
                    answer.headers_mut().insert("x-written", at.into());
                    answer
                }
                Err(error) => failed(&error),
            },
            Some(Asked::Write(number)) => match self.files.write(number, request.body()) {
                Ok(()) => empty(StatusCode::OK),
                Err(error) => failed(&error),
            },
            Some(Asked::Choose(choice)) => {
                self.tell(News::Choose(self.id, choice, responder));
                return None;
            }
            Some(Asked::Say(saying)) => {
                self.tell(News::Say(self.id, saying, responder));
                return None;
            }
            Some(Asked::Print) => {
                self.tell(News::Print(self.id));
                empty(StatusCode::OK)
            }
            Some(Asked::Close) => {
                self.tell(News::AskToClose(self.id));
                empty(StatusCode::OK)
            }
            Some(Asked::Closing(loses)) => {
                self.tell(News::Closing(self.id, loses));
                empty(StatusCode::OK)
            }
        };
        Some((answer, responder))
    }
    /// A file of the page, or the part of it that was asked for: a video is not read from its beginning each time.
    fn file(&self, path: &str, request: &Request<Vec<u8>>) -> Answer {
        let range = request.headers().get("range");
        let range = range.and_then(|range| range.to_str().ok());
        let part = match self.page.read(path, range) {
            Ok(part) => part,
            Err(error) => return failed(&error),
        };
        let (status, range) = match (part.from, part.bytes.is_empty()) {
            (None, _) => (StatusCode::OK, None),
            (Some(_), true) => (
                StatusCode::RANGE_NOT_SATISFIABLE,
                Some(format!("bytes */{}", part.whole)),
            ),
            (Some(from), false) => {
                let last = from + part.bytes.len() as u64 - 1;
                let range = format!("bytes {from}-{last}/{}", part.whole);
                (StatusCode::PARTIAL_CONTENT, Some(range))
            }
        };
        let mut answer = answer(status, part.kind, part.bytes);
        let headers = answer.headers_mut();
        headers.insert("accept-ranges", HeaderValue::from_static("bytes"));
        if let Some(range) = range.and_then(|range| range.parse().ok()) {
            headers.insert("content-range", range);
        }
        answer
    }
    pub fn tell(&self, news: News) {
        // An app that has ended has nothing more to do
        let _ = self.news.send_event(news);
    }
}

/// The hosts of all windows, by the name of the web view that asks.
#[derive(Clone, Default)]
pub struct Hosts(Arc<Mutex<HashMap<String, Arc<Host>>>>);
impl Hosts {
    fn all(&self) -> MutexGuard<'_, HashMap<String, Arc<Host>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
    pub fn add(&self, name: String, host: Arc<Host>) {
        self.all().insert(name, host);
    }
    pub fn remove(&self, name: &str) {
        self.all().remove(name);
    }
    pub fn answer(&self, name: &str, request: Request<Vec<u8>>, responder: RequestAsyncResponder) {
        let host = self.all().get(name).cloned();
        match host {
            Some(host) => host.answer(request, responder),
            // The window has closed
            None => responder.respond(answer(StatusCode::NOT_FOUND, "text/plain", vec![])),
        }
    }
}
