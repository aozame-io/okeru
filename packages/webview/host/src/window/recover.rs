//! The page runs in a process of its own. When that crashes, the page is loaded anew, and only that of the one window. When it only
//! hangs, the person is asked: to load it anew would lose what is not saved.
mod ask;
mod health;
mod watch;

use std::error::Error;
#[cfg(windows)]
use std::thread;
#[cfg(windows)]
use std::time::Duration;
use std::time::Instant;

pub use health::{Health, Reloaded, Why};
use health::{LOOKS_LATER, Look};
use tao::window::WindowId;
#[cfg(target_os = "macos")]
pub use watch::beat;
#[cfg(not(target_os = "macos"))]
pub use watch::watch;
use watch::{call, look_later};

use super::{ADDRESS, App, Closing, News, Shown, is_own};
use crate::app::log;
use crate::app::texts::Text;
#[cfg(windows)]
use crate::window::find;
use crate::window::system;

impl App {
    pub(super) fn hear_of_health(&mut self, news: &News) -> Result<(), Box<dyn Error>> {
        match *news {
            News::Crashed(id, whole) => self.crashed(id, whole)?,
            News::OpenAgain(id) => self.open_again(id)?,
            #[cfg(target_os = "macos")]
            News::Beat => self.beat(),
            #[cfg(not(target_os = "macos"))]
            News::Suspect(id) => self.suspect(id),
            News::Alive(id) => self.alive(id),
            News::Look(id, turn) => self.look(id, turn),
            News::Unfreeze(id, reloads) => self.unfreeze(id, reloads)?,
            // `App::hear` has done it
            _ => {}
        }
        Ok(())
    }

    /// `whole`: not only the page, but all that the web view is made of.
    fn crashed(&mut self, id: WindowId, whole: bool) -> Result<(), Box<dyn Error>> {
        let Some(shown) = self.windows.get_mut(&id) else {
            return Ok(());
        };
        if shown.health.is_gone {
            return Ok(());
        }
        eprintln!("okeru-webview: the page has crashed");
        let what = if whole { "all of the web view" } else { "" };
        log::note("The page crashed", what);
        // It cannot say any more whether it would lose something
        if matches!(shown.closing, Closing::PageIsAsked(_)) {
            self.close(id);
            return Ok(());
        }
        if !shown.health.crashed(Instant::now()) {
            shown.health.is_gone = true;
            self.ask_to_open_again(id);
        } else if whole {
            self.renew(id, Why::Crashed)?;
        } else {
            shown.host.reloaded.next(Why::Crashed);
            shown.view.reload()?;
        }
        Ok(())
    }

    /// Another web view in the same window. The process of one that hangs ends with it, which to reload would not do everywhere.
    fn renew(&mut self, id: WindowId, why: Why) -> Result<(), Box<dyn Error>> {
        let Some(shown) = self.windows.remove(&id) else {
            return Ok(());
        };
        let Shown {
            kind,
            number,
            window,
            #[cfg(unix)]
            finder,
            view,
            host,
            closing,
            is_away,
            menu,
            lines,
            popup,
            #[cfg(windows)]
            unseen,
            mut health,
        } = shown;
        let address = view.url().ok().filter(|address| is_own(address));
        let address = address.unwrap_or_else(|| ADDRESS.to_owned());
        // The new one has the same name, so the old one has to go first
        #[cfg(target_os = "macos")]
        self.linger(&view);
        // One that hangs would stay for a while after its view
        #[cfg(target_os = "linux")]
        {
            use webkit2gtk::WebViewExt as _;
            use wry::WebViewExtUnix as _;
            view.webview().terminate_web_process();
        }
        #[cfg(unix)]
        drop(finder);
        drop(view);
        health.begin();
        host.reloaded.next(why);
        #[cfg_attr(unix, expect(unused_mut, reason = "only Windows tries it again"))]
        let mut view = self.view(&window, &host, &address);
        // What Edge keeps may still be held by the process that ends
        #[cfg(windows)]
        for _ in 0..5 {
            if view.is_ok() {
                break;
            }
            thread::sleep(Duration::from_millis(500));
            view = self.view(&window, &host, &address);
        }
        let view = match view {
            Ok(view) => view,
            Err(error) => {
                self.forget(id, &host);
                return Err(error);
            }
        };
        #[cfg(windows)]
        find::watch(&view);
        let shown = Shown {
            kind,
            number,
            window,
            #[cfg(unix)]
            finder: None,
            view,
            host,
            closing,
            is_away,
            menu,
            lines,
            popup,
            #[cfg(windows)]
            unseen,
            health,
        };
        self.windows.insert(id, shown);
        Ok(())
    }

    /// The page may hang, or only be busy for a moment.
    fn suspect(&mut self, id: WindowId) {
        // Whoever makes the app may have stopped it in the inspector
        if self.about.dev.is_some() {
            return;
        }
        let Some(shown) = self.windows.get_mut(&id) else {
            return;
        };
        if let Some(turn) = shown.health.suspect() {
            call(&shown.view, id, &self.news);
            look_later(id, turn, &self.news);
        }
    }

    #[cfg(target_os = "macos")]
    fn beat(&mut self) {
        let mut all = self.windows.iter();
        let front = all.find(|(_, shown)| shown.window.is_focused());
        if let Some(id) = front.map(|(id, _)| *id) {
            self.suspect(id);
        }
    }

    fn alive(&mut self, id: WindowId) {
        if let Some(shown) = self.windows.get_mut(&id) {
            shown.health.silent = None;
        }
    }

    fn look(&mut self, id: WindowId, turn: u32) {
        let Some(shown) = self.windows.get_mut(&id) else {
            return;
        };
        match shown.health.look(turn, shown.host.stands.is_there()) {
            Look::Nothing => {}
            Look::Again => {
                // While the first page loads, a question to it may be lost
                call(&shown.view, id, &self.news);
                look_later(id, turn, &self.news);
            }
            Look::Ask => {
                log::note("The page did not answer, and the person was asked", "");
                let text = self.texts.say(Text::Frozen);
                let buttons = [Text::Wait, Text::Reload].map(|text| self.texts.say(text));
                let said = system::ask(&shown.window, &self.name, &text, buttons);
                let news = self.news.clone();
                system::wait(said, move |said| {
                    let _ = news.send_event(News::Unfreeze(id, said == Some(false)));
                });
            }
        }
    }

    fn unfreeze(&mut self, id: WindowId, reloads: bool) -> Result<(), Box<dyn Error>> {
        let Some(shown) = self.windows.get_mut(&id) else {
            return Ok(());
        };
        shown.health.is_asked = false;
        // It has come back while the person was asked, so nothing has to be lost
        if shown.health.silent.is_none() {
            return Ok(());
        }
        if reloads {
            log::note("The person chose to load the page anew", "");
            // Only the page that goes was asked whether the window may close
            if matches!(shown.closing, Closing::PageIsAsked(_)) {
                self.stay(id);
            }
            return self.renew(id, Why::Frozen);
        }
        let turn = shown.health.wait(LOOKS_LATER);
        look_later(id, turn, &self.news);
        Ok(())
    }
}

#[cfg(test)]
mod tests;
