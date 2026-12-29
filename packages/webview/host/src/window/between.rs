//! What the windows of one app have to do with each other: a page opens another one at a place, sends it something, such as a tab, and
//! knows which there are.
use super::{App, Begin, News, answered, is_own};
use crate::asked::{Answer, Listed, Opening, Sending, failed, json};
use crate::dropped::Dropped;
use crate::mail;
use crate::names::{Sent, WindowName};
use std::path::PathBuf;
use tao::event_loop::EventLoopWindowTarget;
use tao::window::WindowId;
use wry::RequestAsyncResponder;

pub enum Between {
    /// As `News::Open`, but with a place, and with something for the page.
    Open(Opening, Vec<PathBuf>, RequestAsyncResponder),
    List(RequestAsyncResponder),
    Send(Sending, Vec<PathBuf>, RequestAsyncResponder),
    /// What was sent to this window long ago.
    Late(u64),
    /// The person has let go of what they dragged.
    Dropped(RequestAsyncResponder),
}

impl App {
    pub(super) fn between(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        id: WindowId,
        what: Between,
    ) {
        match what {
            Between::Open(opening, files, responder) => {
                self.open_from(events, id, opening, files, responder);
            }
            Between::List(responder) => responder.respond(json(&self.list(id))),
            Between::Send(Sending { to, data, .. }, files, responder) => match self.named(&to) {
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
    /// The page asks for the list again, when it wants to have it.
    pub(super) fn tell_of_windows(&self) {
        for shown in self.windows.values() {
            // One that is not loaded yet asks later
            let _ = shown.view.evaluate_script("globalThis.okeruWindows?.()");
        }
    }
    fn open_from(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        from: WindowId,
        opening: Opening,
        files: Vec<PathBuf>,
        responder: RequestAsyncResponder,
    ) {
        let address = opening.address.as_ref();
        if !is_own(address) {
            let why = "only a page of the app can be in a window of it";
            let error = std::io::Error::new(std::io::ErrorKind::InvalidInput, why);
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
                match opening.data {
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
        files: Vec<PathBuf>,
        tell: impl FnOnce(Answer) + Send + 'static,
    ) {
        let Some(shown) = self.windows.get(&to) else {
            return tell(mail::gone());
        };
        let number = shown.host.mail.put(data, files, tell);
        let _ = shown.view.evaluate_script("globalThis.okeruSent?.()");
        let news = self.news.clone();
        std::thread::spawn(move || {
            std::thread::sleep(mail::WAITS);
            let _ = news.send_event(News::Between(to, Between::Late(number)));
        });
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
