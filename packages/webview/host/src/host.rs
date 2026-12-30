//! What the windows answer to their pages.
pub mod answer;
pub mod asked;
pub mod connect;
pub mod dev;
pub mod fetch;
pub mod mail;
mod of_files;
mod of_window;
pub mod page;
pub mod pass;
pub mod workers;

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use answer::{Answer, answer, empty, failed, json, refused};
use asked::{Asked, Launched};
use connect::is_listed;
use fetch::Fetches;
use mail::Mail;
use page::Page;
use pass::{Once, Pass};
use tao::event_loop::EventLoopProxy;
use tao::window::WindowId;
use wry::RequestAsyncResponder;
use wry::http::{HeaderValue, Request, StatusCode};

use crate::app::about::About;
use crate::app::allowed::{Allowed, What};
use crate::app::launch::{Begin, Launches};
use crate::app::update::Updates;
use crate::computer::awake::Held;
use crate::files::Files;
use crate::files::disk::{self, Disk, Drafts, Watching};
use crate::menus::WhenClosed;
use crate::names::WindowName;
#[cfg(target_os = "macos")]
use crate::notices::notified;
use crate::programs::Programs;
use crate::programs::helper::Helper;
use crate::programs::link::{self, Linked, Links};
use crate::window::bounds::{Change, Wanted};
use crate::window::recover::Reloaded;
use crate::window::{News, WRITTEN, is_own, system};
const QUESTIONS: &str = "/~okeru/";

/// Web views say who asks, unless they leave it out. The page has the word (`Pass`) too, so this is only for the day when that gets out.
fn is_of_page(request: &Request<Vec<u8>>) -> bool {
    let origin = request.headers().get("origin");
    origin.is_none_or(|origin| origin.as_bytes() == WRITTEN.trim_end_matches('/').as_bytes())
}

/// What a window answers to its page.
pub struct Host {
    pub id: WindowId,
    /// What Windows knows it by.
    #[cfg(windows)]
    pub handle: isize,
    pub page: Arc<Page>,
    pub files: Arc<Files>,
    /// For an app that uses files by where they are.
    pub disk: Option<Arc<Disk>>,
    pub watching: Watching,
    pub drafts: Drafts,
    pub fetches: Arc<Fetches>,
    pub mail: Arc<Mail>,
    /// Whether the page wants to know when the windows change. For Linux to run something in a page takes 3 MB the first time.
    pub hears_windows: AtomicBool,
    pub launches: Launches,
    pub pass: Pass,
    pub once: Once,
    pub about: Arc<About>,
    /// What keeps the page from connecting to others (`connect.rs`).
    pub policy: Option<HeaderValue>,
    pub allowed: Arc<Allowed>,
    pub programs: Programs,
    /// Nothing where the app has none.
    pub helper: Option<Arc<Helper>>,
    /// The same, for one that is written with the crate `okeru`.
    pub links: Option<Arc<Links>>,
    pub linked: Linked,
    pub updates: Option<Arc<Updates>>,
    pub news: EventLoopProxy<News>,
    /// The computer stays awake as long as this is there, and at most as long as the window.
    pub awake: Mutex<Option<Held>>,
    pub reloaded: Reloaded,
    pub stands: Stands,
}
/// How many questions to the person, such as `confirm`, the page waits for. It does nothing else in the meantime, and does not hang.
#[derive(Default)]
pub struct Stands(AtomicUsize);
impl Stands {
    pub fn begin(&self) {
        self.0.fetch_add(1, Ordering::Relaxed);
    }
    pub fn end(&self) {
        self.0.fetch_sub(1, Ordering::Relaxed);
    }
    pub fn is_there(&self) -> bool {
        self.0.load(Ordering::Relaxed) > 0
    }
}
impl Host {
    fn answer(self: &Arc<Self>, request: Request<Vec<u8>>, responder: RequestAsyncResponder) {
        let host = self.clone();
        if request.uri().path().starts_with("/~okeru/disk") {
            disk::run(move || {
                if let Some((answer, responder)) = host.now(&request, responder) {
                    responder.respond(answer);
                }
            });
            return;
        }
        // A large file must not hold the windows up
        workers::run(move || {
            if let Some((answer, responder)) = host.now(&request, responder) {
                responder.respond(answer);
            }
        });
    }
    /// What the page before has left is not for this one.
    pub fn page_begins(&self) {
        self.reloaded.page_begins();
        self.drafts.clear();
    }
    /// Nothing when the first thread will answer.
    fn now(
        &self,
        request: &Request<Vec<u8>>,
        responder: RequestAsyncResponder,
    ) -> Option<(Answer, RequestAsyncResponder)> {
        let path = request.uri().path();
        let Some(name) = path.strip_prefix(QUESTIONS) else {
            return Some((self.marked(self.file(path, request)), responder));
        };
        if !self.pass.is_with(request) || !is_of_page(request) {
            return Some((refused(StatusCode::FORBIDDEN), responder));
        }
        if let Some(answer) = self.once.again(name, request) {
            return Some((answer, responder));
        }
        let answer =
            match Asked::read(name, request.body()) {
                Err(why) => answer(StatusCode::BAD_REQUEST, "text/plain", why.into_bytes()),
                Ok(asked) if !self.may(&asked) => empty(StatusCode::FORBIDDEN),
                Ok(Asked::Launched(is_new)) => json(&self.launches.take(is_new)),
                Ok(
                    asked @ (Asked::Read(..)
                    | Asked::Write(_)
                    | Asked::Overwrite(_)
                    | Asked::List(_)
                    | Asked::Within(..)
                    | Asked::Remove(..)
                    | Asked::Way(..)),
                ) => self
                    .with_turn(|| self.of_a_file(asked, request.body()))
                    .unwrap_or_else(|error| failed(&error)),
                Ok(asked @ (Asked::Disk(_) | Asked::DiskWrite(_) | Asked::DiskDraft(_))) => {
                    self.of_the_disk(asked, request.body())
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
                Ok(
                    Asked::MayNotify | Asked::AskToNotify | Asked::Notify(_) | Asked::Unnotify(_),
                ) if !self.allowed.has(What::Notifications) => json(&"denied"),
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
                Ok(Asked::NoticePicture) => self.picture(request.body()),
                Ok(Asked::Fetch(asked)) => {
                    let reply = Box::new(move |answer| responder.respond(answer));
                    self.fetches
                        .answer(asked, request.body(), &self.about, reply);
                    return None;
                }
                Ok(Asked::Link(asked)) => return self.link(asked, request.body(), responder),
                Ok(asked) => return self.of_the_window(asked, responder),
            };
        self.once.keep(request, &answer);
        Some((answer, responder))
    }
    fn link(
        &self,
        asked: link::Asked,
        frame: &[u8],
        responder: RequestAsyncResponder,
    ) -> Option<(Answer, RequestAsyncResponder)> {
        let Some(links) = &self.links else {
            return Some((empty(StatusCode::FORBIDDEN), responder));
        };
        let answer = match asked {
            link::Asked::Open => json(&self.linked.open(links)),
            // Not that of another window
            link::Asked::Send(number, _)
            | link::Asked::Call(number, _)
            | link::Asked::More(number)
                if !self.linked.is(number) =>
            {
                link::closed()
            }
            link::Asked::Send(number, turn) | link::Asked::Call(number, turn) => {
                let is_call = matches!(asked, link::Asked::Call(..));
                let give = Box::new(move |answer| responder.respond(answer));
                // Not while the helper begins, for that may take its time
                let frame = self.with_turn(|| link::checked(number, frame, &self.files));
                links.send(number, turn, frame, is_call, give);
                return None;
            }
            link::Asked::More(number) => {
                links.more(number, Box::new(move |answer| responder.respond(answer)));
                return None;
            }
        };
        Some((answer, responder))
    }
    /// Whether the maker of the app has said all that this needs.
    fn may(&self, asked: &Asked) -> bool {
        let verifies = matches!(asked, Asked::SetSecret(secret) if secret.verify.is_some());
        // Which commands, `programs` looks at itself
        let runs = matches!(asked, Asked::Program(_));
        needed(asked).is_none_or(|what| self.allowed.has(what))
            && (!verifies || self.allowed.has(What::Identity))
            && (self.about.error_log || !matches!(asked, Asked::Error(_) | Asked::ShowErrors))
            && (!runs || self.allowed.has(What::AnyCommand) || !self.about.runs.is_empty())
    }
    /// The page gets it once it asks. Its files have their numbers from now on: what comes to their places later is not them.
    pub fn launch(&self, begin: Begin) {
        self.launches.add(Launched::new(&self.files, begin));
    }
    /// A page of the app gets a window, and so does a site of `sites`. The browser opens all others.
    pub fn visit(&self, address: String, place: Wanted) {
        if is_own(&address) {
            self.tell(News::Open(self.id, address, place));
        } else if is_listed(&self.about.sites, &address) {
            self.tell(News::Site(self.id, address, place));
        } else {
            system::visit(&address);
        }
    }
    pub fn tell(&self, news: News) {
        // An app that has ended has nothing more to do
        let _ = self.news.send_event(news);
    }
}

/// What the maker of the app has to have said for this. The rest is of every app, and stands here by name: a new question does not
/// compile until somebody has decided what it needs.
fn needed(asked: &Asked) -> Option<What> {
    Some(match asked {
        Asked::Disk(_) | Asked::DiskWrite(_) | Asked::DiskDraft(_) => What::Files,
        Asked::Tray(_) | Asked::WhenClosed(WhenClosed::Tray) => What::Tray,
        Asked::Notice(_) | Asked::NoticePicture | Asked::Unnotice(_) => What::Notifications,
        Asked::Shortcuts(_) | Asked::Shortcut(_) => What::Shortcuts,
        Asked::Login(_) => What::Login,
        Asked::Identity(_) => What::Identity,
        Asked::Change(Change::Top(_)) => What::Top,
        Asked::Mark(_) => What::Badge,
        Asked::Secret(_) | Asked::SetSecret(_) => What::Secrets,
        Asked::Awake(_) => What::Awake,
        Asked::Idle => What::Idle,
        Asked::Power | Asked::WatchSleep => What::Power,
        Asked::Paste(_) | Asked::MayPaste | Asked::AskToPaste(_) => What::Paste,
        Asked::Settings(what) => *what,
        Asked::Device => What::Device,
        Asked::Load(_) => What::Load,
        Asked::Apps => What::Apps,
        Asked::Find(_) => What::Network,
        Asked::Usb => What::Usb,
        Asked::Bluetooth => What::Bluetooth,
        // `answer` tells the page that these are denied, as the web does
        #[cfg(target_os = "macos")]
        Asked::MayNotify | Asked::AskToNotify | Asked::Notify(_) | Asked::Unnotify(_) => {
            return None;
        }
        #[cfg(not(windows))]
        Asked::Copied | Asked::Copy(_) => What::Clipboard,
        Asked::Launched(_)
        | Asked::Reloaded
        | Asked::Blocked(_)
        | Asked::Read(..)
        | Asked::Write(_)
        | Asked::Overwrite(_)
        | Asked::Choose(_)
        | Asked::List(_)
        | Asked::Within(..)
        | Asked::Remove(..)
        | Asked::Way(..)
        | Asked::Closing(_)
        | Asked::Say(_)
        | Asked::Print
        | Asked::Menu(_)
        | Asked::Popup(_)
        | Asked::WhenClosed(WhenClosed::Quit | WhenClosed::Dock)
        // `may` looks at the commands
        | Asked::Program(_)
        | Asked::Fetch(_)
        | Asked::Link(_)
        | Asked::Screens
        | Asked::System
        | Asked::Command(_)
        | Asked::Help(_)
        | Asked::Error(_)
        | Asked::ShowErrors
        | Asked::Show
        | Asked::Hide
        | Asked::Bounds
        | Asked::Change(_)
        | Asked::Open(..)
        | Asked::Visit(_)
        | Asked::Bar(_)
        | Asked::Hold(_)
        | Asked::Zoom
        | Asked::Windows
        | Asked::HearWindows
        | Asked::Send(..)
        | Asked::Take
        | Asked::Took(..)
        | Asked::Dropped
        | Asked::Close
        | Asked::Newer
        | Asked::Update => return None,
    })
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
        let host = self.all().remove(name);
        // Nobody is there any more to see what they do
        if let Some(host) = host {
            host.programs.close();
            host.fetches.stop_all();
            // This is the thread of all windows, and the helper may just begin
            workers::run(move || {
                if let Some(links) = &host.links {
                    host.linked.close(links);
                }
            });
        }
    }
    pub fn answer(&self, name: &str, request: Request<Vec<u8>>, responder: RequestAsyncResponder) {
        let host = self.all().get(&WindowName::given(name)).cloned();
        match host {
            Some(host) => host.answer(request, responder),
            // The window has closed
            None => responder.respond(refused(StatusCode::NOT_FOUND)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whoever_says_to_be_another_is_refused() {
        let from = |origin: &str| {
            is_of_page(
                &Request::builder()
                    .header("origin", origin)
                    .body(vec![])
                    .unwrap(),
            )
        };
        assert!(is_of_page(&Request::new(vec![])));
        assert!(from(WRITTEN.trim_end_matches('/')));
        for other in [
            "null",
            "http://localhost",
            "https://example.com",
            "app://other",
        ] {
            assert!(!from(other), "{other}");
        }
    }
}
