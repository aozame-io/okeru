//! What the windows of one app have to do with each other: a page opens another one at a place, sends it something, such as a tab, and
//! knows which there are.
use std::io::ErrorKind;
use std::sync::atomic::Ordering;
use std::sync::mpsc::{Sender, channel};
use std::time::Instant;
use std::{io, thread};

use tao::event_loop::{EventLoopProxy, EventLoopWindowTarget};
use tao::window::WindowId;
use wry::RequestAsyncResponder;

use super::hear::answered;
use super::{App, News, Shown, is_own};
use crate::app::launch::Begin;
use crate::exchange::dropped::Dropped;
use crate::files::Handle;
use crate::host::answer::{Answer, failed, json};
use crate::host::asked::{Listed, Opening};
use crate::host::mail;
use crate::names::{Sent, WindowName};

pub enum Between {
    /// As `News::Open`, but with a place, and with something for the page.
    Open(Opening, Option<Sent>, Vec<Handle>, RequestAsyncResponder),
    List(RequestAsyncResponder),
    Send(WindowName, Sent, Vec<Handle>, RequestAsyncResponder),
    /// What was sent to this window long ago.
    Late(u64),
    /// The person has let go of what they dragged.
    Dropped(RequestAsyncResponder),
}

/// When something that was sent is late, to which window, and its number there.
pub type Late = (Instant, WindowId, u64);

/// One thread for all that is sent: a page may send many a second, and all wait equally long. It ends with the app.
fn wait_for_late(news: EventLoopProxy<News>) -> Sender<Late> {
    let (give, take) = channel::<Late>();
    thread::spawn(move || {
        for (when, to, number) in take {
            thread::sleep(when.saturating_duration_since(Instant::now()));
            let _ = news.send_event(News::Between(to, Between::Late(number)));
        }
    });
    give
}

impl App {
    pub(super) fn between(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        id: WindowId,
        what: Between,
    ) {
        match what {
            Between::Open(opening, data, files, responder) => {
                self.open_from(events, id, &opening, (data, files), responder);
            }
            Between::List(responder) => responder.respond(json(&self.list(id))),
            Between::Send(to, data, files, responder) => match self.named(&to) {
                Some(id) => self.send(id, data, files, move |answer| responder.respond(answer)),
                None => responder.respond(mail::gone()),
            },
            Between::Late(number) => {
                if let Some(shown) = self.windows.get(&id) {
                    shown.host.mail.late(number);
                }
            }
            Between::Dropped(responder) => {
                if let Some(shown) = self.windows.get(&id) {
                    let all = self.windows.values().map(|one| &one.window);
                    responder.respond(json(&Dropped::of(&shown.window, all).told()));
                }
            }
        }
    }

    /// The page asks for the list again.
    pub(super) fn tell_of_windows(&self) {
        let hears = |shown: &&Shown| shown.host.hears_windows.load(Ordering::Relaxed);
        for shown in self.windows.values().filter(hears) {
            // One that is being loaded again asks later
            let _ = shown.view.evaluate_script("globalThis.okeruWindows?.()");
        }
    }

    fn open_from(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        from: WindowId,
        opening: &Opening,
        (data, files): (Option<Sent>, Vec<Handle>),
        responder: RequestAsyncResponder,
    ) {
        let address = opening.address.as_ref();
        if !is_own(address) {
            let why = "only a page of the app can be in a window of it";
            let error = io::Error::new(ErrorKind::InvalidInput, why);
            return responder.respond(failed(&error));
        }
        let scale = self.windows.get(&from);
        let scale = scale.map_or(1.0, |shown| shown.window.scale_factor());
        let begin = Begin::at(address.to_owned());
        match self.open(events, begin, Some((opening.place, scale)), false) {
            Err(error) => responder.respond(answered(Err(error.to_string()))),
            Ok(id) => {
                let name = WindowName::from(id);
                let news = self.news.clone();
                match data {
                    None => responder.respond(json(&name)),
                    Some(data) => self.send(id, data, files, move |answer| {
                        let is_there = answer.status().is_success();
                        if !is_there {
                            // It was opened for this alone
                            let _ = news.send_event(News::Closing(id, false));
                        }
                        responder.respond(if is_there { json(&name) } else { answer });
                    }),
                }
            }
        }
    }

    fn send(
        &self,
        to: WindowId,
        data: Sent,
        files: Vec<Handle>,
        tell: impl FnOnce(Answer) + Send + 'static,
    ) {
        let Some(shown) = self.windows.get(&to) else {
            return tell(mail::gone());
        };
        let number = shown.host.mail.put(data, files, tell);
        let _ = shown.view.evaluate_script("globalThis.okeruSent?.()");
        let late = self.late.get_or_init(|| wait_for_late(self.news.clone()));
        let _ = late.send((Instant::now() + mail::WAITS, to, number));
    }

    fn list(&self, own: WindowId) -> Vec<Listed> {
        let all = self.windows.iter().map(|(id, shown)| Listed {
            id: (*id).into(),
            title: shown.window.title(),
            is_own: *id == own,
        });
        all.collect()
    }
}
