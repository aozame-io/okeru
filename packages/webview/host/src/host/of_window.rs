//! What a page asks of its window and of the system.
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::{io, thread};

use wry::RequestAsyncResponder;
use wry::http::StatusCode;

use super::Host;
use super::answer::{Answer, done, empty, failed, json, said};
use super::asked::{Arrived, Asked, SignIn};
use crate::app::about::About;
use crate::app::launch::page_for_link;
use crate::app::locked::locked;
use crate::app::texts::Text;
use crate::app::{command, log, login};
use crate::computer::awake::Held;
use crate::computer::idle::seconds;
#[cfg(windows)]
use crate::computer::load::is_seen;
use crate::computer::{apps, bluetooth, device, load, network, os, power, usb};
#[cfg(target_os = "macos")]
use crate::names::NoticeId;
#[cfg(target_os = "macos")]
use crate::notices::notified;
use crate::person::{identity, secrets, settings};
use crate::programs::May;
use crate::window::{Between, News};

impl Host {
    /// Whatever is not about files or what the person is told: the window itself, its menus, and what the web has no name for.
    #[expect(
        clippy::wildcard_enum_match_arm,
        reason = "all others go on to `at_once`"
    )]
    pub(super) fn of_the_window(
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
            Asked::SignIn(wanted) => return Some((self.sign_in(wanted), responder)),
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
                thread::spawn(move || responder.respond(said(network::find(&search))));
                return None;
            }
            // The person may have to answer first
            Asked::Bluetooth => {
                thread::spawn(move || responder.respond(said(bluetooth::list())));
                return None;
            }
            Asked::Secret(secret) => {
                let about = Arc::clone(&self.about);
                thread::spawn(move || {
                    responder.respond(said(secrets::get(&about.id, &secret.name)));
                });
                return None;
            }
            Asked::SetSecret(secret) => {
                let about = Arc::clone(&self.about);
                thread::spawn(move || {
                    responder.respond(done(secrets::set(&about.id, &about.name, &secret)));
                });
                return None;
            }
            // It may take minutes
            Asked::Newer => {
                let Some(updates) = self.updates.clone() else {
                    return Some((empty(StatusCode::FORBIDDEN), responder));
                };
                thread::spawn(move || responder.respond(said(updates.look())));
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

    /// The browser opens, and the page hears later which link has come.
    fn sign_in(&self, wanted: SignIn) -> Answer {
        let back = wanted.back.as_ref();
        if page_for_link(&self.about.links, back).is_none() {
            let why = format!(
                "no link of the app begins as {back} does. Add its first part to `protocol_handlers` in the manifest"
            );
            return failed(&io::Error::new(io::ErrorKind::InvalidInput, why));
        }
        self.tell(News::SignIn(self.id, wanted));
        empty(StatusCode::OK)
    }

    /// What needs no answer of the first thread.
    pub(super) fn at_once(&self, asked: Asked) -> Answer {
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
            Asked::Changed(file) => json(&self.texts.say_of_file(Text::Changed, file.as_ref())),
            Asked::Language(language) => told(News::Language(language)),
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
                done(set.map_err(|error| io::Error::other(error.to_string())))
            }
            Asked::Identity(None) => json(&identity::can()),
            Asked::Awake(wanted) => {
                let mut awake = locked(&self.awake);
                // The new one is there before the old one goes
                let held = wanted
                    .map(|what| Held::new(what, name, &self.texts))
                    .transpose();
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
            Asked::Idle => said(seconds()),
            Asked::Power => json(&power::read()),
            Asked::Settings(what) => json(&settings::show(what, id)),
            Asked::System => json(&os::read()),
            Asked::Device => said(device::read()),
            // The web view of Windows does not tell its page that it is hidden, as the others do
            #[cfg(windows)]
            Asked::Load(true) if !is_seen(self.handle) => json(&()),
            Asked::Load(_) => said(load::read()),
            Asked::Apps => said(apps::read()),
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

    pub(super) fn command(&self, wanted: Option<bool>) -> Answer {
        let Some(name) = &self.about.command else {
            return empty(StatusCode::FORBIDDEN);
        };
        let Some(wanted) = wanted else {
            return json(&command::is_set(name));
        };
        // What `okeru-webview dev` opens is soon gone
        if wanted && self.about.dev.is_some() {
            return failed(&io::Error::other("only the app that is made has it"));
        }
        done(command::set(name, wanted))
    }

    /// What the system calls a notification of this window.
    #[cfg(target_os = "macos")]
    pub(super) fn notice(&self, id: NoticeId) -> notified::Name {
        notified::Name::new(self.id.into(), id)
    }
}
