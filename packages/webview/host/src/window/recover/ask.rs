//! What the person is asked when nothing else has helped.
use std::error::Error;

use tao::window::WindowId;

use super::health::{Health, Why};
use crate::app::texts::Text;
use crate::window::{App, News, system};

impl App {
    pub(super) fn ask_to_open_again(&mut self, id: WindowId) {
        // The question stands in the window
        self.show(id);
        let Some(shown) = self.windows.get(&id) else {
            return;
        };
        let text = self.texts.say(Text::Crashed);
        let buttons = [Text::OpenAgain, Text::Close].map(|text| self.texts.say(text));
        let said = system::ask(&shown.window, &self.name, &text, buttons);
        let news = self.news.clone();
        system::wait(said, move |said| {
            let _ = news.send_event(if said == Some(true) {
                News::OpenAgain(id)
            } else {
                News::Close(id)
            });
        });
    }

    pub(super) fn open_again(&mut self, id: WindowId) -> Result<(), Box<dyn Error>> {
        if let Some(shown) = self.windows.get_mut(&id) {
            shown.health = Health::default();
        }
        self.renew(id, Why::Crashed)
    }
}
