//! What the windows answer to their pages.
use crate::about::About;
use crate::allowed::{Allowed, What};
use crate::asked::{Answer, Arrived, Asked, Given, Launched, Once, Pass, answer, failed, json};
use crate::awake::Held;
use crate::bluetooth;
use crate::bounds::{Change, Wanted};
use crate::command;
use crate::connect::is_listed;
use crate::disk::{self, Disk, Drafts, Watching};
use crate::fetch::Fetches;
use crate::files::{FileNumber, Files};
use crate::helper::Helper;
use crate::identity;
use crate::launch::{Begin, Launches};
use crate::link::{self, Linked, Links};
use crate::log;
use crate::login;
use crate::mail::Mail;
use crate::menus::WhenClosed;
#[cfg(target_os = "macos")]
use crate::names::NoticeId;
use crate::names::WindowName;
use crate::network;
use crate::notices::Picture;
#[cfg(target_os = "macos")]
use crate::notified;
use crate::page::Page;
use crate::programs::{May, Programs};
use crate::secrets;
use crate::settings;
use crate::system;
use crate::update::Updates;
use crate::usb;
use crate::window::recover::Reloaded;
use crate::window::{Between, News, WRITTEN, is_own};
use crate::workers;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use tao::event_loop::EventLoopProxy;
use tao::window::WindowId;
use wry::RequestAsyncResponder;
use wry::http::{HeaderValue, Request, StatusCode};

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
/// Whoever may not ask. A frame can show this, too, and it would be a page of the app without the policy that all others have.
fn refused(status: StatusCode) -> Answer {
    let mut answer = empty(status);
    answer.headers_mut().insert(
        "content-security-policy",
        HeaderValue::from_static("default-src 'none'; sandbox"),
    );
    answer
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
        crate::workers::run(move || {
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
    /// A file with what the browser has to know of it.
    fn marked(&self, mut answer: Answer) -> Answer {
        // Also with a file that is no page: a worker has the policy that it came with
        if let Some(policy) = &self.policy {
            answer
                .headers_mut()
                .append("content-security-policy", policy.clone());
        }
        if self.allowed.has(What::Threads) {
            crate::threads::mark(&mut answer);
        }
        answer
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
    /// With what the page has as a handle, while nobody puts something else in its place.
    pub fn with_turn<T>(&self, task: impl FnOnce() -> T) -> T {
        let _turn = self.disk.as_ref().map(|disk| disk.together());
        task()
    }
    /// A file that the page has as a handle, or what lies in such a folder.
    fn of_a_file(&self, asked: Asked, body: &[u8]) -> std::io::Result<Answer> {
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
    fn picture(&self, bytes: &[u8]) -> Answer {
        let folder = crate::system::kept_in(&self.about.id)
            .map_err(|error| std::io::Error::other(error.to_string()));
        said(folder.and_then(|folder| Picture::keep(&folder, bytes)))
    }
    fn write(
        &self,
        number: FileNumber,
        write: impl FnOnce(&Files) -> std::io::Result<()>,
    ) -> std::io::Result<Answer> {
        let new = self.files.not_there(number);
        write(&self.files)?;
        // It was chosen when nothing could be opened there yet
        if let Some(path) = new {
            self.tell(News::Used(vec![path]));
        }
        Ok(done(Ok(())))
    }
    fn of_the_disk(&self, asked: Asked, body: &[u8]) -> Answer {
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
    /// Whatever is not about files or what the person is told: the window itself, its menus, and what the web has no name for.
    fn of_the_window(
        &self,
        asked: Asked,
        responder: RequestAsyncResponder,
    ) -> Option<(Answer, RequestAsyncResponder)> {
        let news = match asked {
            Asked::Menu(items) => News::SetMenu(self.id, items, responder),
            Asked::Popup(popup) => News::ShowPopup(self.id, popup, responder),
            Asked::Notice(notice) => News::Notice(notice, responder),
            Asked::Unnotice(id) => {
                self.tell(News::Unnotice(id));
                return Some((empty(StatusCode::OK), responder));
            }
            Asked::Tray(tray) => News::SetTray(self.id, tray, responder),
            Asked::Shortcuts(shortcuts) => News::SetShortcuts(self.id, shortcuts, responder),
            Asked::Shortcut(key) => News::LookAtKey(self.id, key, responder),
            Asked::Identity(Some(verify)) => News::Verify(self.id, verify, responder),
            Asked::Bar(bar) if self.about.overlay => News::Bar(self.id, bar, responder),
            Asked::Bounds => News::Bounds(self.id, responder),
            Asked::Screens => News::Screens(self.id, responder),
            Asked::Paste(text) => News::Paste(self.id, text, responder),
            Asked::MayPaste => News::MayPaste(responder),
            Asked::AskToPaste(look) => News::AskToPaste(look, responder),
            Asked::WatchSleep => News::WatchSleep(responder),
            Asked::Windows => News::Between(self.id, Between::List(responder)),
            Asked::Dropped => News::Between(self.id, Between::Dropped(responder)),
            Asked::Open(opening, data) => {
                match self.with_turn(|| self.files.handles(&opening.files)) {
                    Ok(files) => {
                        let what = Between::Open(opening, data, files, responder);
                        News::Between(self.id, what)
                    }
                    Err(error) => return Some((failed(&error), responder)),
                }
            }
            Asked::Send(sending, data) => {
                match self.with_turn(|| self.files.handles(&sending.files)) {
                    Ok(files) => {
                        let what = Between::Send(sending.to, data, files, responder);
                        News::Between(self.id, what)
                    }
                    Err(error) => return Some((failed(&error), responder)),
                }
            }
            // Only what the maker has said, so that a page cannot find out what else there is at home
            Asked::Find(search) if !self.about.services.contains(&search.service) => {
                return Some((empty(StatusCode::FORBIDDEN), responder));
            }
            // It takes seconds, and the few threads that stay are for files
            Asked::Find(search) => {
                std::thread::spawn(move || responder.respond(said(network::find(&search))));
                return None;
            }
            // The person may have to answer first
            Asked::Bluetooth => {
                std::thread::spawn(move || responder.respond(said(bluetooth::list())));
                return None;
            }
            Asked::Secret(secret) => {
                let about = self.about.clone();
                std::thread::spawn(move || {
                    responder.respond(said(secrets::get(&about.id, &secret.name)));
                });
                return None;
            }
            Asked::SetSecret(secret) => {
                let about = self.about.clone();
                std::thread::spawn(move || {
                    responder.respond(done(secrets::set(&about.id, &about.name, &secret)));
                });
                return None;
            }
            // It may take minutes
            Asked::Newer => {
                let Some(updates) = self.updates.clone() else {
                    return Some((empty(StatusCode::FORBIDDEN), responder));
                };
                std::thread::spawn(move || responder.respond(said(updates.look())));
                return None;
            }
            Asked::Program(question) => {
                let may = May {
                    allowed: &self.allowed,
                    commands: &self.about.runs,
                    files: &self.files,
                    disk: self.disk.as_ref(),
                };
                self.programs.answer(*question, &may, responder);
                return None;
            }
            Asked::Help(help) => match (
                &self.helper,
                self.with_turn(|| help.with_paths(&self.files)),
            ) {
                (None, _) => return Some((empty(StatusCode::FORBIDDEN), responder)),
                (_, Err(error)) => return Some((failed(&error), responder)),
                (Some(helper), Ok(help)) => {
                    helper.ask(help, move |answer| responder.respond(said(answer)));
                    return None;
                }
            },
            asked => return Some((self.at_once(asked), responder)),
        };
        self.tell(news);
        None
    }
    /// What needs no answer of the first thread.
    fn at_once(&self, asked: Asked) -> Answer {
        let told = |news| {
            self.tell(news);
            empty(StatusCode::OK)
        };
        let About { id, name, .. } = &*self.about;
        match asked {
            Asked::HearWindows => {
                self.hears_windows.store(true, Ordering::Relaxed);
                empty(StatusCode::OK)
            }
            Asked::WhenClosed(what) => told(News::WhenClosed(what)),
            Asked::Show => told(News::Show(self.id)),
            Asked::Hide => told(News::Hide(self.id)),
            Asked::Visit(visit) => {
                self.visit(visit.address.as_ref().to_owned(), visit.place);
                json(&())
            }
            Asked::Take => {
                let handed = self.mail.hand();
                handed.map_or_else(
                    || json(&()),
                    |handed| Arrived::new(&self.files, handed).told(),
                )
            }
            Asked::Bar(_) | Asked::Hold(_) | Asked::Zoom if !self.about.overlay => {
                empty(StatusCode::FORBIDDEN)
            }
            Asked::Hold(hold) => told(News::Hold(self.id, hold)),
            Asked::Zoom => told(News::Zoom(self.id)),
            Asked::Took(number, failure) => {
                self.mail.done(number, failure);
                empty(StatusCode::OK)
            }
            Asked::Change(change) => told(News::Change(self.id, change)),
            Asked::Mark(mark) => told(News::Mark(self.id, mark)),
            Asked::Print => told(News::Print(self.id)),
            Asked::Close => told(News::AskToClose(self.id)),
            Asked::Closing(loses) => told(News::Closing(self.id, loses)),
            Asked::Login(None) => json(&login::is_set(id)),
            Asked::Login(Some(login)) => {
                let set = login::set(id, name, login.wanted, login.hidden);
                done(set.map_err(|error| std::io::Error::other(error.to_string())))
            }
            Asked::Identity(None) => json(&identity::can()),
            Asked::Awake(wanted) => {
                let mut awake = self.awake.lock().unwrap_or_else(PoisonError::into_inner);
                // The new one is there before the old one goes
                let held = wanted.map(|what| Held::new(what, name)).transpose();
                done(held.map(|held| *awake = held))
            }
            Asked::Blocked(address) => {
                eprintln!(
                    "okeru-webview: the page may not connect to {:?}. Add it to `connect` in okeru.config.ts",
                    address.as_ref()
                );
                empty(StatusCode::OK)
            }
            Asked::Reloaded => json(&self.reloaded.why()),
            Asked::Error(error) => {
                log::note("An error in the page", error.as_ref());
                empty(StatusCode::OK)
            }
            Asked::ShowErrors => said(log::show()),
            Asked::Idle => said(crate::idle::seconds()),
            Asked::Power => json(&crate::power::read()),
            Asked::Settings(what) => json(&settings::show(what, id)),
            Asked::System => json(&crate::os::read()),
            Asked::Device => said(crate::device::read()),
            // The web view of Windows does not tell its page that it is hidden, as the others do
            #[cfg(windows)]
            Asked::Load(true) if !crate::load::is_seen(self.handle) => json(&()),
            Asked::Load(_) => said(crate::load::read()),
            Asked::Apps => said(crate::apps::read()),
            Asked::Usb => said(usb::list()),
            Asked::Command(wanted) => self.command(wanted),
            Asked::Update => match &self.updates {
                None => empty(StatusCode::FORBIDDEN),
                Some(updates) if !updates.is_ready() => empty(StatusCode::NOT_FOUND),
                Some(_) => told(News::Update),
            },
            _ => empty(StatusCode::BAD_REQUEST),
        }
    }
    fn command(&self, wanted: Option<bool>) -> Answer {
        let Some(name) = &self.about.command else {
            return empty(StatusCode::FORBIDDEN);
        };
        let Some(wanted) = wanted else {
            return json(&command::is_set(name));
        };
        // What `okeru-webview dev` opens is soon gone
        if wanted && self.about.dev.is_some() {
            return failed(&std::io::Error::other("only the app that is made has it"));
        }
        done(command::set(name, wanted))
    }
    /// What the system calls a notification of this window.
    #[cfg(target_os = "macos")]
    fn notice(&self, id: NoticeId) -> notified::Name {
        notified::Name::new(self.id.into(), id)
    }
    /// A file of the page, or the part of it that was asked for: a video is not read from its beginning each time.
    fn file(&self, path: &str, request: &Request<Vec<u8>>) -> Answer {
        if let Some(server) = self.about.dev {
            return server.answer(request).unwrap_or_else(|error| {
                let text = format!("the development server does not answer: {error}");
                answer(StatusCode::BAD_GATEWAY, "text/plain", text.into_bytes())
            });
        }
        if path.ends_with("wav") {
            eprintln!("HEAD {:?}", request.headers());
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

/// What the maker of the app has to have said for this. The rest is of every app.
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
        _ => return None,
    })
}
fn empty(status: StatusCode) -> Answer {
    answer(status, "text/plain", vec![])
}
fn done(what: std::io::Result<()>) -> Answer {
    what.map_or_else(|error| failed(&error), |()| empty(StatusCode::OK))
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
