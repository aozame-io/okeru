//! What all windows of the app share: the picture beside the clock and the keys that work everywhere.
mod keys;

use std::collections::HashMap;
use std::panic::{AssertUnwindSafe, catch_unwind};

use global_hotkey::GlobalHotKeyManager;
use global_hotkey::hotkey::HotKey;
#[cfg(target_os = "linux")]
use gtk::glib;
pub use keys::Shortcut;
use muda::ContextMenu;
use serde::Deserialize;
use tao::event_loop::EventLoopProxy;
use tray_icon::{Icon, MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};

use super::item::{BETWEEN, Chosen, Item, What};
use super::made::{Outcome, plain};
#[cfg(target_os = "linux")]
use super::tray;
use crate::app::texts::Texts;
use crate::names::{Label, PageAddress, WindowName};
use crate::window::News;

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tray {
    pub tooltip: Label,
    pub items: Vec<Item>,
    /// A PNG picture in the page, or that of the app.
    pub icon: Option<PageAddress>,
    /// On a Mac: only its form is shown, in the colour of the others.
    #[cfg(target_os = "macos")]
    pub is_template: bool,
    /// The app goes on when its last window is closed: the window is only hidden.
    pub stays: bool,
}

/// What happens when the person closes the last window. The same words as in `WhenClosed` in `src/page/system.ts`.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum WhenClosed {
    #[default]
    Quit,
    /// The app stays in the Dock, or in the taskbar.
    Dock,
    /// Only the picture beside the clock stays.
    Tray,
}

/// Width, height and the dots of a picture.
type Picture = (u32, u32, Vec<u8>);

/// What the tray was made of, to make it again if the desktop has not heard of it.
#[cfg(target_os = "linux")]
struct Made {
    tray: Tray,
    of: WindowName,
    picture: Option<Picture>,
    tries: u8,
}

#[cfg_attr(
    not(target_os = "macos"),
    expect(unused_variables, reason = "only a Mac has templates")
)]
fn show_icon(there: &TrayIcon, icon: Option<Icon>, tray: &Tray) -> tray_icon::Result<()> {
    #[cfg(target_os = "macos")]
    if tray.is_template {
        return there.set_icon_templated(icon);
    }
    there.set_icon(icon)
}

/// Whether the window of this name asked for it.
fn is_of(tray: &TrayIcon, of: &WindowName) -> bool {
    let of_which = tray.id().as_ref().split_once(BETWEEN);
    of_which.is_some_and(|(window, _)| window == of.as_ref())
}

/// What an app has only once. Nothing of it is made before a page asks for it.
#[derive(Default)]
pub struct Shared {
    tray: Option<TrayIcon>,
    #[cfg(target_os = "linux")]
    made: Option<Made>,
    /// How many trays there have been.
    trays: u32,
    pub stays: bool,
    pub when_closed: WhenClosed,
    keys: Option<GlobalHotKeyManager>,
    /// By the name of the window that asked.
    taken: HashMap<WindowName, Vec<HotKey>>,
}

impl Shared {
    pub fn set_tray(
        &mut self,
        tray: &Tray,
        of: &WindowName,
        picture: Option<Picture>,
        texts: &Texts,
        news: &EventLoopProxy<News>,
    ) -> Outcome<()> {
        #[cfg(target_os = "linux")]
        let (before, made) = (
            self.trays,
            Made {
                tray: tray.clone(),
                of: of.clone(),
                picture: picture.clone(),
                tries: 0,
            },
        );
        self.make_tray(tray, of, picture, texts, news)?;
        #[cfg(target_os = "linux")]
        if self.trays != before {
            self.made = Some(made);
            self.look_later(news);
        } else if let Some(looked_at) = &mut self.made {
            *looked_at = Made {
                tries: looked_at.tries,
                ..made
            };
        }
        Ok(())
    }

    #[cfg(target_os = "linux")]
    fn look_later(&self, news: &EventLoopProxy<News>) {
        let (which, news) = (self.trays, news.clone());
        glib::timeout_add_local_once(tray::SETTLED, move || {
            let _ = news.send_event(News::LookAtTray(which));
        });
    }

    /// Makes the tray again if the desktop does not know of it. `which`: only if there was no other since.
    #[cfg(target_os = "linux")]
    pub fn look_at_tray(&mut self, which: u32, texts: &Texts, news: &EventLoopProxy<News>) {
        if which != self.trays {
            return;
        }
        let is_lost = self.tray.as_ref().is_some_and(tray::is_lost);
        let made = self.made.take();
        let Some(mut made) = made.filter(|made| is_lost && made.tries < tray::TRIES) else {
            return;
        };
        made.tries += 1;
        self.tray = None;
        // It could be made before, and the app is of use without it
        let _ = self.make_tray(&made.tray, &made.of, made.picture.clone(), texts, news);
        self.made = Some(made);
        self.look_later(news);
    }

    fn make_tray(
        &mut self,
        tray: &Tray,
        of: &WindowName,
        picture: Option<Picture>,
        texts: &Texts,
        news: &EventLoopProxy<News>,
    ) -> Outcome<()> {
        let menu = plain(&tray.items, of, texts)?;
        let menu = (!tray.items.is_empty()).then(|| Box::new(menu) as Box<dyn ContextMenu>);
        let icon = picture
            .map(|(width, height, dots)| Icon::from_rgba(dots, width, height))
            .transpose()?;
        // Linux has no way to take a menu away again
        let can_change = menu.is_some() || !cfg!(target_os = "linux");
        let there = self.tray.as_ref();
        if let Some(there) = there.filter(|there| can_change && is_of(there, of)) {
            there.set_menu(menu);
            there.set_tooltip(Some(tray.tooltip.as_ref()))?;
            show_icon(there, icon, tray)?;
            self.stays = tray.stays;
            return Ok(());
        }
        self.tray = None;
        self.trays = self.trays.wrapping_add(1);
        let mut builder = TrayIconBuilder::new()
            // On Linux the one before keeps its name for good, and a second of that name is shown to nobody
            .with_id(format!("{of}{BETWEEN}{}", self.trays))
            .with_tooltip(tray.tooltip.as_ref())
            // As the systems do it: on Windows a click is for the app, and the other button for the menu
            .with_menu_on_left_click(cfg!(target_os = "macos"));
        if let Some(menu) = menu {
            builder = builder.with_menu(menu);
        }
        let news = news.clone();
        TrayIconEvent::set_event_handler(Some(move |event| {
            if let TrayIconEvent::Click {
                id,
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let (of, _) = id.as_ref().split_once(BETWEEN).unwrap_or_default();
                let chosen = Chosen::Of(WindowName::given(of), What::Tray);
                let _ = news.send_event(News::Chosen(chosen));
            }
        }));
        // A Linux without the library for this makes it panic
        let made = catch_unwind(AssertUnwindSafe(|| builder.build()));
        let made = made.map_err(|_| "this system has no place for it")??;
        show_icon(&made, icon, tray)?;
        self.tray = Some(made);
        self.stays = tray.stays;
        Ok(())
    }

    pub fn remove_tray(&mut self) {
        self.tray = None;
        #[cfg(target_os = "linux")]
        {
            self.made = None;
        }
        self.stays = false;
    }

    /// `when_closed`, as far as the person has a way back: without a picture beside the clock the app stays in the Dock.
    pub fn when_closed(&self) -> WhenClosed {
        #[cfg(target_os = "linux")]
        let is_seen = self.tray.is_some() && tray::has_watcher();
        #[cfg(not(target_os = "linux"))]
        let is_seen = self.tray.is_some();
        match self.when_closed {
            WhenClosed::Tray if !is_seen => WhenClosed::Dock,
            wanted @ (WhenClosed::Quit | WhenClosed::Dock | WhenClosed::Tray) => wanted,
        }
    }

    /// The window of this name is gone.
    pub fn forget(&mut self, of: &WindowName, news: &EventLoopProxy<News>) {
        self.set_keys(&[], of, news);
        if self.tray.as_ref().is_some_and(|tray| is_of(tray, of)) {
            self.remove_tray();
        }
    }
}
