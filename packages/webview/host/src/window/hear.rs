//! Does what the first thread is told.
use std::error::Error;
#[cfg(windows)]
use std::ffi;
use std::io;

use tao::event_loop::EventLoopWindowTarget;
use tao::window::Window;

use super::{App, News, bounds, title_bar};
use crate::app::launch::Begin;
#[cfg(target_os = "macos")]
use crate::app::launch::Launch;
use crate::exchange::clipboard;
use crate::host::answer::{Answer, failed, json};
#[cfg(target_os = "macos")]
use crate::menus::Chosen;
use crate::notices;
use crate::person::identity;

/// Whether the text is in the clipboard now.
#[cfg(windows)]
pub(super) fn copy(window: &Window, text: &str) -> bool {
    use tao::platform::windows::WindowExtWindows as _;
    clipboard::write(text, window.hwnd() as *mut ffi::c_void)
}

#[cfg(unix)]
pub(super) fn copy(_: &Window, text: &str) -> bool {
    clipboard::write(text)
}

pub(super) fn answered(said: Result<(), String>) -> Answer {
    match said {
        Ok(()) => json(&()),
        Err(error) => failed(&io::Error::other(error)),
    }
}

impl App {
    pub fn hear(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        news: News,
    ) -> Result<(), Box<dyn Error>> {
        match news {
            News::Open(from, address, wanted) => {
                let from = self.windows.get(&from);
                let scale = from.map_or(1.0, |shown| shown.window.scale_factor());
                self.open(events, Begin::at(address), Some((wanted, scale)), false)?;
            }
            News::Site(from, address, wanted) => {
                let beside = self.windows.get(&from).map(|shown| &shown.window);
                self.sites
                    .open(events, self.icon.as_ref(), beside, &address, wanted)?;
            }
            News::SignIn(id, wanted) => self.sign_in(id, wanted),
            News::SiteAt(id, address) => self.sites.is_at(id, &address),
            News::Launch(launch) => self.launch(events, launch)?,
            News::Notice(notice, responder) => {
                notices::show(&notice, &self.about, &self.folder, &self.news, responder);
            }
            News::Unnotice(id) => notices::take_back(&id, &self.about, &self.news),
            News::Pressed(page) => self.pressed(events, page)?,
            #[cfg(target_os = "macos")]
            News::Quit => self.quit(),
            #[cfg(target_os = "macos")]
            News::LetGo => drop(self.leaving.pop_front()),
            News::SetMenu(id, items, responder) => {
                let said = self.set_menu(id, items).map_err(|error| error.to_string());
                responder.respond(answered(said));
            }
            News::ShowPopup(id, popup, responder) => {
                let said = self
                    .show_popup(id, &popup)
                    .map_err(|error| error.to_string());
                responder.respond(answered(said));
            }
            News::SetTray(id, tray, responder) => {
                let said = self.set_tray(id, tray).map_err(|error| error.to_string());
                responder.respond(answered(said));
            }
            #[cfg(target_os = "linux")]
            News::LookAtTray(which) => self.shared.look_at_tray(which, &self.texts, &self.news),
            News::SetShortcuts(id, shortcuts, responder) => {
                let refused = self.shared.set_keys(&shortcuts, &id.into(), &self.news);
                let refused: Vec<&str> = refused.iter().map(AsRef::as_ref).collect();
                responder.respond(json(&refused));
            }
            News::Verify(id, verify, responder) => {
                if let Some(shown) = self.windows.get(&id) {
                    identity::verify(&shown.window, &verify.reason, move |verdict| {
                        responder.respond(json(&verdict));
                    });
                }
            }
            News::LookAtKey(id, key, responder) => {
                responder.respond(json(&self.shared.look_at_key(&key, &id.into())));
            }
            News::Language(language) => self.go_on_in(language)?,
            News::WhenClosed(what) => self.shared.when_closed = what,
            #[cfg(target_os = "macos")]
            News::Chosen(Chosen::Page(open)) => {
                let open = Some(open);
                self.launch(
                    events,
                    Launch {
                        open,
                        ..Launch::default()
                    },
                )?;
            }
            News::Chosen(chosen) => self.choose(chosen)?,
            News::Run(id, script) => {
                if let Some(shown) = self.windows.get(&id) {
                    // The page may be on its way to another one
                    let _ = shown.view.evaluate_script(&script);
                }
            }
            News::WatchSleep(responder) => {
                let said = self.watch_sleep().map_err(|error| error.to_string());
                responder.respond(answered(said));
            }
            News::Slept(is_asleep) => self.slept(is_asleep)?,
            News::Screens(id, responder) => responder.respond(json(&self.screens(id))),
            News::Between(id, what) => self.between(events, id, what),
            news => self.hear_of_one(news)?,
        }
        Ok(())
    }

    /// What only the window itself is to do, or what the person is asked in it.
    pub(super) fn hear_of_one(&mut self, news: News) -> Result<(), Box<dyn Error>> {
        match news {
            News::Paste(id, text, responder) => {
                if let Some(shown) = self.windows.get(&id) {
                    let copy = |text: &str| copy(&shown.window, text);
                    self.paster
                        .begin(text.as_ref(), copy, responder, &self.news);
                }
            }
            News::Pasting => self.paster.go_on(&self.news),
            News::MayPaste(responder) => {
                let may = self.paster.may();
                // The page goes on now, and nothing is to stand there that asks for it
                #[cfg(target_os = "macos")]
                self.guide.take_if(|_| may);
                responder.respond(json(&may));
            }
            News::AskToPaste(look, responder) => {
                responder.respond(json(&self.ask_to_paste(look)));
            }
            #[cfg(target_os = "macos")]
            News::Guide => self.follow(),
            News::Show(id) => self.show(id),
            News::Hide(id) => {
                if let Some(shown) = self.windows.get(&id) {
                    shown.window.set_visible(false);
                }
            }
            News::Bounds(id, responder) => {
                if let Some(shown) = self.windows.get(&id) {
                    responder.respond(json(&bounds::of(&shown.window)));
                }
            }
            News::Change(id, change) => {
                if let Some(shown) = self.windows.get(&id) {
                    change.apply(&shown.window);
                }
            }
            News::Bar(id, bar, responder) => self.lay_bar(id, bar, responder),
            News::Hold(id, hold) => {
                if let Some(shown) = self.windows.get(&id) {
                    hold.drag(&shown.window);
                }
            }
            News::Zoom(id) => {
                if let Some(shown) = self.windows.get(&id) {
                    title_bar::zoom(&shown.window);
                }
            }
            #[cfg(windows)]
            News::Over(id, is_over) => {
                if let Some(shown) = self.windows.get(&id) {
                    shown
                        .view
                        .evaluate_script(&format!("okeruOver({is_over})"))?;
                }
            }
            News::Mark(id, mark) => self.mark(id, mark),
            News::AskToClose(id) => self.ask_to_close(id),
            #[cfg(target_os = "macos")]
            News::Notified(name) => self.notified(&name)?,
            #[cfg(target_os = "linux")]
            News::Find(id, find) => self.find(id, find),
            News::Print(id) => {
                if let Some(shown) = self.windows.get(&id) {
                    shown.view.print()?;
                }
            }
            #[cfg(unix)]
            News::Copied(responder) => {
                clipboard::read(move |text| responder.respond(json(&text)));
            }
            #[cfg(unix)]
            News::Copy(text) => {
                clipboard::write(&text);
            }
            News::Say(id, saying, responder) => self.say(id, &saying, responder),
            News::Title(id, title) => self.retitle(id, &title),
            News::Choose(id, choice, responder) => self.choose_files(id, &choice, responder),
            News::Update => {
                self.is_updating = true;
                self.quit();
            }
            News::Used(paths) => self.used(paths),
            News::Stay(id) => self.stay(id),
            News::Closing(id, false) => self.close(id),
            News::Close(id) => self.let_go(id),
            News::Silent(id) => self.close_silent(id),
            News::Closing(id, true) => self.ask_to_leave(id),
            news => self.hear_of_health(&news)?,
        }
        Ok(())
    }
}
