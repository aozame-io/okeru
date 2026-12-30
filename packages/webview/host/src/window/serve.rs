//! What a window does for its page, once the page has asked for it.
#[cfg(target_os = "macos")]
use std::error::Error;
use std::io;
use std::sync::Arc;

use tao::window::WindowId;
use wry::RequestAsyncResponder;

#[cfg(target_os = "macos")]
use super::title_bar;
use super::title_bar::Bar;
use super::{App, News, screens, system};
use crate::computer::power;
use crate::host::answer::json;
use crate::host::asked::{Choice, Given, Saying};
use crate::menus::badge::Mark;
#[cfg(target_os = "macos")]
use crate::notices::notified::Name;
use crate::person::guide::Look;
#[cfg(target_os = "macos")]
use crate::person::guide::{Begun, Guide, later};

impl App {
    /// Whether the app may paste already.
    #[cfg(not(target_os = "macos"))]
    pub(super) fn ask_to_paste(&self, _: Option<Look>) -> bool {
        self.paster.ask()
    }

    #[cfg(target_os = "macos")]
    pub(super) fn ask_to_paste(&mut self, look: Option<Look>) -> bool {
        let may = self.paster.ask();
        let is_followed = self.guide.is_some();
        self.guide = look.filter(|_| !may).and_then(|look| {
            Guide::new(&Begun {
                name: &self.name,
                texts: &self.texts,
                look,
            })
        });
        if self.guide.is_some() && !is_followed {
            later(&self.news);
        }
        may
    }

    #[cfg(target_os = "macos")]
    pub(super) fn follow(&mut self) {
        let may = self.paster.may();
        self.guide.take_if(|guide| may || !guide.follow());
        if self.guide.is_some() {
            later(&self.news);
        }
    }

    /// Gives the page how far from the left the buttons of the system reach.
    pub(super) fn lay_bar(&self, id: WindowId, bar: Bar, responder: RequestAsyncResponder) {
        let Some(shown) = self.windows.get(&id) else {
            return;
        };
        #[cfg(target_os = "macos")]
        let reach = title_bar::mac::place(&shown.window, &shown.view, bar.height);
        #[cfg(windows)]
        if let Some(unseen) = &shown.unseen {
            unseen.place(&shown.window, bar.button);
        }
        #[cfg(target_os = "linux")]
        let _ = (shown, bar);
        #[cfg(not(target_os = "macos"))]
        let reach = 0.0;
        responder.respond(json(&reach));
    }

    /// On the icon of the app, as the windows want it.
    pub fn show_marks(&self) {
        #[cfg(target_os = "linux")]
        self.marks.show(&self.about.id);
        #[cfg(target_os = "macos")]
        if let Some(shown) = self.windows.values().next() {
            self.marks.show(&shown.window);
        }
        #[cfg(windows)]
        for shown in self.windows.values() {
            self.marks.show(&shown.window);
        }
    }

    pub(super) fn mark(&mut self, id: WindowId, mark: Mark) {
        if self.windows.contains_key(&id) {
            self.marks.hear(id, mark);
            self.show_marks();
        }
    }

    /// The person has clicked on a notification.
    #[cfg(target_os = "macos")]
    pub(super) fn notified(&self, name: &Name) -> Result<(), Box<dyn Error>> {
        let id = self.named(&name.of);
        if let Some(shown) = id.and_then(|id| self.windows.get(&id)) {
            shown.window.set_focus();
            let id = serde_json::to_string(name.id.as_ref())?;
            shown
                .view
                .evaluate_script(&format!("okeruNotified({id})"))?;
        }
        Ok(())
    }

    pub(super) fn choose_files(
        &self,
        id: WindowId,
        choice: &Choice,
        responder: RequestAsyncResponder,
    ) {
        let Some(shown) = self.windows.get(&id) else {
            return;
        };
        let paths = system::choose(&shown.window, choice, self.about.test);
        let host = Arc::clone(&shown.host);
        let news = self.news.clone();
        system::wait(paths, move |paths| {
            // Nobody puts something else there before the page has it
            let given = host.with_turn(|| {
                let given = paths.iter().map(|path| Given::new(&host.files, path));
                given.collect::<Vec<_>>()
            });
            responder.respond(json(&given));
            let _ = news.send_event(News::Used(paths));
        });
    }

    /// Only once, and only for an app that wants it.
    pub(super) fn watch_sleep(&mut self) -> io::Result<()> {
        if !self.hears_sleep {
            power::watch(&self.news)?;
            self.hears_sleep = true;
        }
        Ok(())
    }

    pub(super) fn slept(&self, is_asleep: bool) -> wry::Result<()> {
        let script = format!("okeruSlept({is_asleep})");
        self.windows
            .values()
            .try_for_each(|shown| shown.view.evaluate_script(&script))
    }

    pub(super) fn screens(&self, id: WindowId) -> Vec<screens::Screen> {
        let shown = self.windows.get(&id);
        shown.map_or_else(Vec::new, |shown| screens::all(&shown.window))
    }

    pub(super) fn say(&self, id: WindowId, saying: &Saying, responder: RequestAsyncResponder) {
        if let Some(shown) = self.windows.get(&id) {
            let said = system::say(
                &shown.window,
                &self.name,
                &saying.text,
                saying.asks,
                &self.texts,
            );
            let host = Arc::clone(&shown.host);
            host.stands.begin();
            system::wait(said, move |agreed| {
                host.stands.end();
                responder.respond(json(&agreed));
            });
        }
    }

    pub(super) fn retitle(&mut self, id: WindowId, title: &str) {
        if self.sites.has(id) {
            return self.sites.retitle(id, title.to_owned());
        }
        if let Some(shown) = self.windows.get(&id) {
            let own = self.name.as_ref();
            shown
                .window
                .set_title(if title.is_empty() { own } else { title });
        }
        self.tell_of_windows();
    }
}
