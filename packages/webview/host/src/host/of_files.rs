//! What a page asks of the files: of the app, of the person, and by where they are.
use std::io;

use wry::http::{HeaderValue, Request, StatusCode};

use super::Host;
use super::answer::{Answer, answer, done, empty, failed, json, said};
use super::asked::{Asked, Given};
use crate::app::allowed::What;
use crate::app::threads::mark;
use crate::files::{FileNumber, Files};
use crate::notices::Picture;
use crate::window::News;
use crate::window::system::kept_in;

impl Host {
    /// A file that the page has as a handle, or what lies in such a folder.
    #[expect(
        clippy::wildcard_enum_match_arm,
        reason = "`answer` in host.rs gives it only these"
    )]
    pub(super) fn of_a_file(&self, asked: Asked, body: &[u8]) -> io::Result<Answer> {
        Ok(match asked {
            Asked::Read(number, range) => {
                let (read, at) = self.files.read(number, range)?;
                let mut answer = read.told();
                answer.headers_mut().insert("x-written", at.into());
                answer
            }
            Asked::Write(number) => self.write(number, |files| files.write(number, body))?,
            Asked::Overwrite(number) => {
                self.write(number, |files| files.overwrite(number, body))?
            }
            Asked::List(number) => {
                let paths = self.files.inside(number)?;
                let given = paths
                    .iter()
                    .map(|path| Given::inside(&self.files, number, path));
                json(&given.collect::<Vec<_>>())
            }
            Asked::Within(number, what) => {
                let path = self.files.within(number, &what)?;
                json(&Given::inside(&self.files, number, &path))
            }
            Asked::Remove(number, what) => done(self.files.remove(number, &what)),
            Asked::Way(folder, to) => said(self.files.way(folder, to)),
            _ => empty(StatusCode::BAD_REQUEST),
        })
    }

    /// For a notification.
    pub(super) fn picture(&self, bytes: &[u8]) -> Answer {
        let folder = kept_in(&self.about.id).map_err(|error| io::Error::other(error.to_string()));
        said(folder.and_then(|folder| Picture::keep(&folder, bytes)))
    }

    pub(super) fn write(
        &self,
        number: FileNumber,
        write: impl FnOnce(&Files) -> io::Result<()>,
    ) -> io::Result<Answer> {
        let new = self.files.not_there(number);
        write(&self.files)?;
        // It was chosen when nothing could be opened there yet
        if let Some(path) = new {
            self.tell(News::Used(vec![path]));
        }
        Ok(done(Ok(())))
    }

    pub(super) fn of_the_disk(&self, asked: Asked, body: &[u8]) -> Answer {
        match (&self.disk, asked) {
            (Some(disk), Asked::Disk(question)) => {
                let (news, id) = (self.news.clone(), self.id);
                let tell = move |script| {
                    let _ = news.send_event(News::Run(id, script));
                };
                disk.answer(question, &self.files, &self.watching, tell)
            }
            (Some(disk), Asked::DiskWrite(how)) => disk.write(&how, body),
            (Some(disk), Asked::DiskDraft(step)) => disk.draft(step, body, &self.drafts),
            _ => empty(StatusCode::FORBIDDEN),
        }
    }

    /// A file of the page, or the part of it that was asked for: a video is not read from its beginning each time.
    pub(super) fn file(&self, path: &str, request: &Request<Vec<u8>>) -> Answer {
        if let Some(server) = self.about.dev {
            return server.answer(request).unwrap_or_else(|error| {
                let text = format!("the development server does not answer: {error}");
                answer(StatusCode::BAD_GATEWAY, "text/plain", text.into_bytes())
            });
        }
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

    /// A file with what the browser has to know of it.
    pub(super) fn marked(&self, mut answer: Answer) -> Answer {
        // Also with a file that is no page: a worker has the policy that it came with
        if let Some(policy) = &self.policy {
            answer
                .headers_mut()
                .append("content-security-policy", policy.clone());
        }
        if self.allowed.has(What::Threads) {
            mark(&mut answer);
        }
        answer
    }

    /// With what the page has as a handle, while nobody puts something else in its place.
    pub fn with_turn<T>(&self, task: impl FnOnce() -> T) -> T {
        let _turn = self.disk.as_ref().map(|disk| disk.together());
        task()
    }
}
