//! The menus of the windows and the picture beside the clock, and what the person chooses in them.
use std::error::Error;
use std::io;

#[cfg(target_os = "linux")]
use gtk::prelude::WidgetExt;
#[cfg(unix)]
use muda::dpi::LogicalPosition;
#[cfg(windows)]
use muda::dpi::PhysicalPosition;
use tao::window::{Fullscreen, WindowId};

#[cfg(windows)]
use super::find;
#[cfg(unix)]
use super::find::{Find, Finder};
use super::{App, Shown, icon};
#[cfg(target_os = "linux")]
use crate::exchange::clipboard::edit;
use crate::menus;
use crate::menus::{Chosen, Item, Popup, Role, Tray, What};

impl App {
    pub(super) fn set_menu(
        &mut self,
        id: WindowId,
        items: Vec<Item>,
    ) -> Result<(), Box<dyn Error>> {
        let made = menus::menu(&items, &id.into(), &self.name, &self.texts)?;
        let Some(shown) = self.windows.get_mut(&id) else {
            return Ok(());
        };
        let before = shown.menu.take();
        #[cfg(target_os = "linux")]
        {
            use tao::platform::unix::WindowExtUnix as _;
            let window = shown.window.gtk_window();
            if let Some(before) = before {
                before.remove_for_gtk_window(window)?;
            }
            if !items.is_empty() {
                made.init_for_gtk_window(window, shown.window.default_vbox())?;
                if let Some(bar) = made.clone().gtk_menubar_for_gtk_window(window) {
                    menus::color(&bar);
                }
                // Its place is that of the title bar, which the page paints. The page then looks for the keys (`src/page/system.ts`)
                if self.about.overlay {
                    made.hide_for_gtk_window(window)?;
                }
            }
        }
        #[cfg(windows)]
        {
            use tao::platform::windows::WindowExtWindows as _;
            let window = shown.window.hwnd();
            // SAFETY: it is the handle of a window that is there, as it is one of ours.
            unsafe {
                if let Some(before) = before {
                    before.remove_for_hwnd(window)?;
                }
                if !items.is_empty() {
                    made.init_for_hwnd(window)?;
                    if self.about.overlay {
                        made.hide_for_hwnd(window)?;
                    }
                }
            }
        }
        #[cfg(target_os = "macos")]
        {
            // It is gone only after the new one has taken its place
            if shown.window.is_focused() {
                made.init_for_nsapp();
            }
            drop(before);
        }
        shown.menu = Some(made);
        shown.lines = items;
        Ok(())
    }

    /// The systems come back from it only once it is closed.
    pub(super) fn show_popup(&mut self, id: WindowId, popup: &Popup) -> Result<(), Box<dyn Error>> {
        use muda::ContextMenu as _;
        let menu = menus::plain(&popup.items, &id.into(), &self.texts)?;
        let Some(shown) = self.windows.get_mut(&id) else {
            return Ok(());
        };
        let menu = &*shown.popup.insert(menu);
        #[cfg(target_os = "linux")]
        {
            use tao::platform::unix::WindowExtUnix as _;
            use wry::WebViewExtUnix as _;
            // The place is one of the window, which has its own menus above the page
            let page = WidgetExt::allocation(&shown.view.webview());
            let at = popup.at.map(|(x, y)| {
                LogicalPosition::new(x + f64::from(page.x()), y + f64::from(page.y()))
            });
            menu.show_context_menu_for_gtk_window(
                shown.window.gtk_window().as_ref(),
                at.map(Into::into),
            );
        }
        #[cfg(windows)]
        {
            use tao::platform::windows::WindowExtWindows as _;
            let at = popup.at.map(|(x, y)| PhysicalPosition::new(x, y));
            // SAFETY: it is the handle of a window that is there, as it is one of ours.
            unsafe { menu.show_context_menu_for_hwnd(shown.window.hwnd(), at.map(Into::into)) };
        }
        #[cfg(target_os = "macos")]
        {
            use tao::platform::macos::WindowExtMacOS as _;
            let at = popup.at.map(|(x, y)| LogicalPosition::new(x, y));
            // SAFETY: it is the view of a window that is there, as it is one of ours.
            unsafe {
                menu.show_context_menu_for_nsview(shown.window.ns_view(), at.map(Into::into))
            };
        }
        Ok(())
    }

    /// A Mac has the menus of the window in front.
    #[cfg(target_os = "macos")]
    pub fn show_menu(&self, id: Option<WindowId>) {
        let shown = id.and_then(|id| self.windows.get(&id));
        let own = shown.and_then(|shown| shown.menu.as_ref());
        own.unwrap_or(&self.menu).init_for_nsapp();
    }

    /// What the page would get there.
    pub(super) fn file(&self, address: &str) -> io::Result<Vec<u8>> {
        if let Some(server) = self.about.dev {
            return server.file(address);
        }
        self.page.read(address, None).map(|part| part.bytes)
    }

    pub(super) fn set_tray(
        &mut self,
        id: WindowId,
        tray: Option<Tray>,
    ) -> Result<(), Box<dyn Error>> {
        let Some(tray) = tray else {
            self.tray = None;
            self.shared.remove_tray();
            // There is no other way back to a window that is hidden
            #[cfg(target_os = "macos")]
            menus::dock::show(true);
            return Ok(());
        };
        let file = match &tray.icon {
            Some(address) => self.file(address.as_ref()).ok(),
            None => icon::file_beside(&self.beside),
        };
        let picture = file.and_then(|file| icon::dots(&file));
        self.shared
            .set_tray(&tray, &id.into(), picture, &self.texts, &self.news)?;
        self.tray = Some((id, tray));
        Ok(())
    }

    #[cfg(unix)]
    pub(super) fn find(&mut self, id: WindowId, find: Find) {
        if let Some(shown) = self.windows.get_mut(&id) {
            if shown.finder.is_none() {
                shown.finder = Finder::new(&shown.view, self.about.overlay, &self.texts);
            }
            if let Some(finder) = &shown.finder {
                finder.go(&shown.view, find);
            }
        }
    }

    pub(super) fn choose(&mut self, chosen: Chosen) -> Result<(), Box<dyn Error>> {
        #[cfg(target_os = "macos")]
        if let Chosen::Find(find) = chosen {
            if let Some(id) = self.front {
                self.find(id, find);
            }
            return Ok(());
        }
        let Chosen::Of(name, what) = chosen else {
            self.quit();
            return Ok(());
        };
        let Some(id) = self.named(&name) else {
            return Ok(());
        };
        // A Mac has one menu for all windows
        #[cfg(target_os = "macos")]
        if let What::Does(role @ (Role::Close | Role::Minimize | Role::Fullscreen)) = &what
            && let Some(site) = self.sites.front()
        {
            #[expect(
                clippy::wildcard_enum_match_arm,
                reason = "it is one of the three above"
            )]
            match role {
                Role::Close => drop(self.close_site(site)),
                Role::Minimize => self.sites.minimize(site),
                _ => self.sites.fill_screen(site),
            }
            return Ok(());
        }
        match what {
            What::Does(Role::Quit) => self.quit(),
            What::Does(Role::Close) => self.ask_to_close(id),
            #[cfg(unix)]
            What::Does(Role::Find) => self.find(id, Find::Open),
            #[cfg(windows)]
            What::Does(Role::Find) => {
                if let Some(shown) = self.windows.get(&id) {
                    find::open(&shown.view)?;
                }
            }
            What::Does(Role::Minimize) => {
                if let Some(shown) = self.windows.get(&id) {
                    shown.window.set_minimized(true);
                }
            }
            What::Does(Role::Fullscreen) => {
                if let Some(Shown { window, .. }) = self.windows.get(&id) {
                    let is_full = window.fullscreen().is_some();
                    window.set_fullscreen((!is_full).then_some(Fullscreen::Borderless(None)));
                }
            }
            #[cfg(target_os = "linux")]
            What::Does(role) => {
                if let Some(shown) = self.windows.get(&id) {
                    edit(&shown.view, role);
                }
            }
            // The other systems do it themselves
            #[cfg(not(target_os = "linux"))]
            What::Does(_) => {}
            What::Tray => {
                self.show(id);
                self.tell_chosen(id, "tray", true)?;
            }
            What::Line(line) => self.tell_chosen(id, line.as_ref(), false)?,
        }
        Ok(())
    }

    pub(super) fn tell_chosen(
        &self,
        id: WindowId,
        what: &str,
        is_tray: bool,
    ) -> Result<(), Box<dyn Error>> {
        if let Some(shown) = self.windows.get(&id) {
            let what = serde_json::to_string(what)?;
            let script = format!("okeruChosen({what}, {is_tray})");
            shown.view.evaluate_script(&script)?;
        }
        Ok(())
    }
}
