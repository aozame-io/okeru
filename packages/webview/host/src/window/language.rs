//! The page goes on in another language, and what the window says goes with it.
use std::error::Error;

use tao::window::WindowId;

use super::App;
#[cfg(target_os = "macos")]
use crate::menus;
#[cfg(target_os = "macos")]
use crate::menus::dock;
use crate::names::Language;
#[cfg(target_os = "macos")]
use crate::names::WindowName;

impl App {
    /// What is shown already is made again. All else is said in the new language from now on.
    pub(super) fn go_on_in(&mut self, language: Language) -> Result<(), Box<dyn Error>> {
        if !self.texts.go_on_in(language) {
            return Ok(());
        }
        #[cfg(unix)]
        for shown in self.windows.values_mut() {
            shown.finder = None;
        }
        let with_menu = self
            .windows
            .iter()
            .filter(|(_, shown)| shown.menu.is_some());
        let with_menu: Vec<WindowId> = with_menu.map(|(id, _)| *id).collect();
        for id in with_menu {
            let lines = self.windows.get(&id).map(|shown| shown.lines.clone());
            self.set_menu(id, lines.unwrap_or_default())?;
        }
        #[cfg(target_os = "macos")]
        {
            self.menu = menus::menu(&[], &WindowName::given(""), &self.name, &self.texts)?;
            self.show_menu(self.front);
            dock::change(&self.about.entries(&self.texts.language()))?;
        }
        #[cfg(windows)]
        self.write_jump_list(vec![]);
        // The one of a window that has gone went with it
        if let Some((id, tray)) = self.tray.take_if(|(id, _)| self.windows.contains_key(id)) {
            self.set_tray(id, Some(tray))?;
        }
        Ok(())
    }
}
