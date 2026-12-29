//! What the windows answer to their pages.
use crate::about::About;
use crate::allowed::{Allowed, What};
use crate::asked::{Answer, Asked, Given, Launched, Pass, answer, failed, json};
use crate::awake::Held;
use crate::bluetooth;
use crate::bounds::{Change, Opening};
use crate::command;
use crate::files::Files;
use crate::identity;
use crate::launch::Launches;
use crate::login;
use crate::menus::WhenClosed;
#[cfg(target_os = "macos")]
use crate::names::NoticeId;
use crate::names::WindowName;
use crate::network;
#[cfg(target_os = "macos")]
use crate::notified;
use crate::page::Page;
use crate::secrets;
use crate::usb;
use crate::window::{News, is_own};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use tao::event_loop::EventLoopProxy;
use tao::window::WindowId;
use wry::RequestAsyncResponder;
use wry::http::{HeaderValue, Request, StatusCode};

const QUESTIONS: &str = "/~okeru/";

/// What a window answers to its page.
pub struct Host {
    pub id: WindowId,
    /// What Windows knows it by.
    #[cfg(windows)]
    pub handle: isize,
    pub page: Arc<Page>,
    pub files: Arc<Files>,
    pub launches: Launches,
    pub pass: Pass,
    pub about: Arc<About>,
    pub allowed: Arc<Allowed>,
    pub news: EventLoopProxy<News>,
    /// The computer stays awake as long as this is there, and at most as long as the window.
    pub awake: Mutex<Option<Held>>,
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
        if !self.pass.is_with(request) {
            return Some((empty(StatusCode::FORBIDDEN), responder));
        }
        let answer = match Asked::read(name, request.body()) {
            Err(why) => answer(StatusCode::BAD_REQUEST, "text/plain", why.into_bytes()),
            Ok(Asked::Launched(is_new)) => self.launched(is_new),
            Ok(Asked::Read(number)) => match self.files.read(number) {
                Ok((body, at)) => {
                    let mut answer = answer(StatusCode::OK, "application/octet-stream", body);
                    answer.headers_mut().insert("x-written", at.into());
                    answer
                }
                Err(error) => failed(&error),
            },
            Ok(Asked::Write(number)) => match self.files.write(number, request.body()) {
                Ok(()) => empty(StatusCode::OK),
                Err(error) => failed(&error),
            },
            Ok(Asked::Overwrite(number)) => match self.files.overwrite(number, request.body()) {
                Ok(()) => empty(StatusCode::OK),
                Err(error) => failed(&error),
            },
            Ok(Asked::List(number)) => self.give(self.files.inside(number)),
            Ok(Asked::Within(number, what)) => {
                let path = self.files.within(number, &what);
                match path {
                    Ok(path) => json(&Given::new(&self.files, &path)),
                    Err(error) => failed(&error),
                }
            }
            Ok(Asked::Remove(number, what)) => match self.files.remove(number, &what) {
                Ok(()) => empty(StatusCode::OK),
                Err(error) => failed(&error),
            },
            Ok(Asked::Way(folder, to)) => match self.files.way(folder, to) {
                Ok(way) => json(&way),
                Err(error) => failed(&error),
            },
            #[cfg(not(windows))]
            Ok(Asked::Copied | Asked::Copy(_)) if !self.allowed.has(What::Clipboard) => {
                empty(StatusCode::FORBIDDEN)
            }
            #[cfg(not(windows))]
            Ok(Asked::Copied) => {
                self.tell(News::Copied(responder));
                return None;
            }
            #[cfg(not(windows))]
            Ok(Asked::Copy(text)) => {
                self.tell(News::Copy(text));
                empty(StatusCode::OK)
            }
            Ok(Asked::Choose(choice)) => {
                self.tell(News::Choose(self.id, choice, responder));
                return None;
            }
            Ok(Asked::Say(saying)) => {
                self.tell(News::Say(self.id, saying, responder));
                return None;
            }
            #[cfg(target_os = "macos")]
            Ok(Asked::MayNotify | Asked::AskToNotify | Asked::Notify(_) | Asked::Unnotify(_))
                if !self.allowed.has(What::Notifications) =>
            {
                json(&"denied")
            }
            #[cfg(target_os = "macos")]
            Ok(Asked::MayNotify) => {
                notified::state(&self.news, responder);
                return None;
            }
            #[cfg(target_os = "macos")]
            Ok(Asked::AskToNotify) => {
                notified::ask(&self.news, responder);
                return None;
            }
            #[cfg(target_os = "macos")]
            Ok(Asked::Notify(notice)) => {
                notified::show(
                    &self.news,
                    &self.notice(notice.id.clone()),
                    &notice,
                    responder,
                );
                return None;
            }
            #[cfg(target_os = "macos")]
            Ok(Asked::Unnotify(id)) => {
                notified::take_back(&self.news, &self.notice(id));
                empty(StatusCode::OK)
            }
            Ok(asked) => return self.of_the_window(asked, responder),
        };
        Some((answer, responder))
    }
    /// Whatever is not about files or what the person is told: the window itself, its menus, and what the web has no name for.
    fn of_the_window(
        &self,
        asked: Asked,
        responder: RequestAsyncResponder,
    ) -> Option<(Answer, RequestAsyncResponder)> {
        let empty = |status| answer(status, "text/plain", vec![]);
        let answer = match asked {
            Asked::Tray(_) if !self.allowed.has(What::Tray) => empty(StatusCode::FORBIDDEN),
            Asked::Shortcuts(_) | Asked::Shortcut(_) if !self.allowed.has(What::Shortcuts) => {
                empty(StatusCode::FORBIDDEN)
            }
            Asked::WhenClosed(WhenClosed::Tray) if !self.allowed.has(What::Tray) => {
                empty(StatusCode::FORBIDDEN)
            }
            Asked::Login(_) if !self.allowed.has(What::Login) => empty(StatusCode::FORBIDDEN),
            Asked::Identity(_) if !self.allowed.has(What::Identity) => empty(StatusCode::FORBIDDEN),
            Asked::Change(Change::Top(_)) if !self.allowed.has(What::Top) => {
                empty(StatusCode::FORBIDDEN)
            }
            Asked::Mark(_) if !self.allowed.has(What::Badge) => empty(StatusCode::FORBIDDEN),
            Asked::Secret(_) | Asked::SetSecret(_) if !self.allowed.has(What::Secrets) => {
                empty(StatusCode::FORBIDDEN)
            }
            Asked::Awake(_) if !self.allowed.has(What::Awake) => empty(StatusCode::FORBIDDEN),
            Asked::Idle if !self.allowed.has(What::Idle) => empty(StatusCode::FORBIDDEN),
            Asked::Power | Asked::WatchSleep if !self.allowed.has(What::Power) => {
                empty(StatusCode::FORBIDDEN)
            }
            Asked::Idle => match crate::idle::seconds() {
                Ok(seconds) => json(&seconds),
                Err(error) => failed(&error),
            },
            Asked::Power => json(&crate::power::read()),
            Asked::WatchSleep => {
                self.tell(News::WatchSleep(responder));
                return None;
            }
            Asked::Screens => {
                self.tell(News::Screens(self.id, responder));
                return None;
            }
            Asked::Device if !self.allowed.has(What::Device) => empty(StatusCode::FORBIDDEN),
            Asked::Load(_) if !self.allowed.has(What::Load) => empty(StatusCode::FORBIDDEN),
            Asked::Apps if !self.allowed.has(What::Apps) => empty(StatusCode::FORBIDDEN),
            Asked::Menu(items) => {
                self.tell(News::SetMenu(self.id, items, responder));
                return None;
            }
            Asked::Popup(popup) => {
                self.tell(News::ShowPopup(self.id, popup, responder));
                return None;
            }
            Asked::Tray(tray) => {
                self.tell(News::SetTray(self.id, tray, responder));
                return None;
            }
            Asked::Shortcuts(shortcuts) => {
                self.tell(News::SetShortcuts(self.id, shortcuts, responder));
                return None;
            }
            Asked::Shortcut(key) => {
                self.tell(News::LookAtKey(self.id, key, responder));
                return None;
            }
            Asked::WhenClosed(what) => {
                self.tell(News::WhenClosed(what));
                empty(StatusCode::OK)
            }
            Asked::Login(None) => json(&login::is_set(&self.about.id)),
            Asked::Login(Some(login)) => {
                let About { id, name, .. } = &*self.about;
                match login::set(id, name, login.wanted, login.hidden) {
                    Ok(()) => empty(StatusCode::OK),
                    Err(error) => failed(&std::io::Error::other(error.to_string())),
                }
            }
            Asked::Identity(None) => json(&identity::can()),
            Asked::Identity(Some(verify)) => {
                self.tell(News::Verify(self.id, verify, responder));
                return None;
            }
            Asked::Awake(wanted) => {
                let mut awake = self.awake.lock().unwrap_or_else(PoisonError::into_inner);
                // The new one is there before the old one goes
                match wanted
                    .map(|what| Held::new(what, &self.about.name))
                    .transpose()
                {
                    Ok(held) => {
                        *awake = held;
                        empty(StatusCode::OK)
                    }
                    Err(error) => failed(&error),
                }
            }
            Asked::Secret(secret) => match secrets::get(&self.about.id, &secret.name) {
                Ok(text) => json(&text),
                Err(error) => failed(&error),
            },
            Asked::SetSecret(secret) => {
                match secrets::set(&self.about.id, &self.about.name, &secret) {
                    Ok(()) => empty(StatusCode::OK),
                    Err(error) => failed(&error),
                }
            }
            Asked::System => json(&crate::os::read()),
            Asked::Device => said(crate::device::read()),
            // The web view of Windows does not tell its page that it is hidden, as the others do
            #[cfg(windows)]
            Asked::Load(true) if !crate::load::is_seen(self.handle) => json(&()),
            Asked::Load(_) => said(crate::load::read()),
            Asked::Apps => said(crate::apps::read()),
            // Only what the maker has said, so that a page cannot find out what else there is at home
            Asked::Find(search)
                if !self.allowed.has(What::Network)
                    || !self.about.services.contains(&search.service) =>
            {
                empty(StatusCode::FORBIDDEN)
            }
            Asked::Find(search) => {
                // It takes seconds, and the few threads that stay are for files
                std::thread::spawn(move || {
                    responder.respond(match network::find(&search) {
                        Ok(found) => json(&found),
                        Err(error) => failed(&error),
                    });
                });
                return None;
            }
            Asked::Usb if !self.allowed.has(What::Usb) => empty(StatusCode::FORBIDDEN),
            Asked::Usb => match usb::list() {
                Ok(found) => json(&found),
                Err(error) => failed(&error),
            },
            Asked::Bluetooth if !self.allowed.has(What::Bluetooth) => empty(StatusCode::FORBIDDEN),
            Asked::Bluetooth => {
                // The person may have to answer first
                std::thread::spawn(move || {
                    responder.respond(match bluetooth::list() {
                        Ok(found) => json(&found),
                        Err(error) => failed(&error),
                    });
                });
                return None;
            }
            Asked::Command(wanted) => self.command(wanted),
            Asked::Show => {
                self.tell(News::Show(self.id));
                empty(StatusCode::OK)
            }
            Asked::Hide => {
                self.tell(News::Hide(self.id));
                empty(StatusCode::OK)
            }
            Asked::Bounds => {
                self.tell(News::Bounds(self.id, responder));
                return None;
            }
            Asked::Open(Opening { address, place }) => {
                if is_own(address.as_ref()) {
                    self.tell(News::Open(self.id, address.as_ref().to_owned(), place));
                    empty(StatusCode::OK)
                } else {
                    empty(StatusCode::BAD_REQUEST)
                }
            }
            Asked::Change(change) => {
                self.tell(News::Change(self.id, change));
                empty(StatusCode::OK)
            }
            Asked::Mark(mark) => {
                self.tell(News::Mark(self.id, mark));
                empty(StatusCode::OK)
            }
            Asked::Print => {
                self.tell(News::Print(self.id));
                empty(StatusCode::OK)
            }
            Asked::Close => {
                self.tell(News::AskToClose(self.id));
                empty(StatusCode::OK)
            }
            Asked::Closing(loses) => {
                self.tell(News::Closing(self.id, loses));
                empty(StatusCode::OK)
            }
            _ => empty(StatusCode::BAD_REQUEST),
        };
        Some((answer, responder))
    }
    fn command(&self, wanted: Option<bool>) -> Answer {
        let Some(name) = &self.about.command else {
            return answer(StatusCode::FORBIDDEN, "text/plain", vec![]);
        };
        let Some(wanted) = wanted else {
            return json(&command::is_set(name));
        };
        // What `okeru-webview dev` opens is soon gone
        if wanted && self.about.dev.is_some() {
            return failed(&std::io::Error::other("only the app that is made has it"));
        }
        match command::set(name, wanted) {
            Ok(()) => answer(StatusCode::OK, "text/plain", vec![]),
            Err(error) => failed(&error),
        }
    }
    /// What the system calls a notification of this window.
    #[cfg(target_os = "macos")]
    fn notice(&self, id: NoticeId) -> notified::Name {
        notified::Name::new(self.id.into(), id)
    }
    fn launched(&self, is_new: bool) -> Answer {
        let give = |path: &PathBuf| Given::new(&self.files, path);
        let all = self
            .launches
            .take(is_new)
            .into_iter()
            .map(|begin| Launched {
                files: begin.paths.iter().map(give).collect(),
                target: begin.page,
            });
        json(&all.collect::<Vec<_>>())
    }
    /// Lets the page touch these.
    fn give(&self, paths: std::io::Result<Vec<PathBuf>>) -> Answer {
        match paths {
            Ok(paths) => {
                let given = paths.iter().map(|path| Given::new(&self.files, path));
                json(&given.collect::<Vec<_>>())
            }
            Err(error) => failed(&error),
        }
    }
    /// A file of the page, or the part of it that was asked for: a video is not read from its beginning each time.
    fn file(&self, path: &str, request: &Request<Vec<u8>>) -> Answer {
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
    pub fn tell(&self, news: News) {
        // An app that has ended has nothing more to do
        let _ = self.news.send_event(news);
    }
}

fn said<T: serde::Serialize>(what: std::io::Result<T>) -> Answer {
    match what {
        Ok(what) => json(&what),
        Err(error) => failed(&error),
    }
}

/// The hosts of all windows, by the name of the web view that asks.
#[derive(Clone, Default)]
pub struct Hosts(Arc<Mutex<HashMap<WindowName, Arc<Host>>>>);
impl Hosts {
    fn all(&self) -> MutexGuard<'_, HashMap<WindowName, Arc<Host>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
    pub fn add(&self, name: WindowName, host: Arc<Host>) {
        self.all().insert(name, host);
    }
    pub fn remove(&self, name: &WindowName) {
        self.all().remove(name);
    }
    pub fn answer(&self, name: &str, request: Request<Vec<u8>>, responder: RequestAsyncResponder) {
        let host = self.all().get(&WindowName::given(name)).cloned();
        match host {
            Some(host) => host.answer(request, responder),
            // The window has closed
            None => responder.respond(answer(StatusCode::NOT_FOUND, "text/plain", vec![])),
        }
    }
}
