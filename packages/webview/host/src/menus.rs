//! The menus of a window, the picture beside the clock and the keys that work everywhere, as the page asks for them.
use crate::window::News;
use global_hotkey::hotkey::HotKey;
use global_hotkey::{GlobalHotKeyEvent, GlobalHotKeyManager, HotKeyState};
use muda::{CheckMenuItem, IsMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu};
use serde::Deserialize;
use std::collections::HashMap;
use std::error::Error;
use std::panic::{AssertUnwindSafe, catch_unwind};
use tao::event_loop::EventLoopProxy;
use tray_icon::{Icon, MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};

type Outcome<T> = Result<T, Box<dyn Error>>;

/// A line of a menu.
#[derive(Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Item {
    /// What the page knows it by.
    pub id: String,
    pub label: String,
    /// Such as `CmdOrCtrl+N`.
    pub key: Option<String>,
    /// What the system does itself, such as `copy`. A line between others is `separator`.
    pub role: Option<String>,
    /// Whether there is a mark at it. Without this there never is.
    pub checked: Option<bool>,
    pub disabled: bool,
    /// Those of a menu in the menu.
    pub items: Option<Vec<Item>>,
}
impl Item {
    /// Also in the menus in it.
    #[cfg(target_os = "macos")]
    fn has(&self, role: &str) -> bool {
        let inside = self.items.iter().flatten().any(|item| item.has(role));
        inside || self.role.as_deref() == Some(role)
    }
}

/// Before the id that the page gave stands the name of its window, for all windows tell of their menus in one place.
pub const BETWEEN: char = ' ';
/// Of the picture beside the clock, when it is clicked itself.
pub const TRAY: &str = "tray";
/// What the window does itself where the system does not, and how it is called unless the page has another word.
const ROLES: [(&str, &str); 10] = [
    ("close", "Close"),
    ("copy", "Copy"),
    ("cut", "Cut"),
    ("fullscreen", "Full Screen"),
    ("minimize", "Minimize"),
    ("paste", "Paste"),
    ("quit", "Quit"),
    ("redo", "Redo"),
    ("selectAll", "Select All"),
    ("undo", "Undo"),
];

/// Those that the system does. To close and to quit ask the page first, wherever they are.
fn of_role(role: &str, label: &str) -> Option<PredefinedMenuItem> {
    if role == "separator" {
        return Some(PredefinedMenuItem::separator());
    }
    let text = Some(label).filter(|label| !label.is_empty());
    match role {
        _ if cfg!(target_os = "linux") => None,
        "copy" => Some(PredefinedMenuItem::copy(text)),
        "cut" => Some(PredefinedMenuItem::cut(text)),
        "paste" => Some(PredefinedMenuItem::paste(text)),
        "redo" => Some(PredefinedMenuItem::redo(text)),
        "selectAll" => Some(PredefinedMenuItem::select_all(text)),
        "undo" => Some(PredefinedMenuItem::undo(text)),
        _ => None,
    }
}

/// `of`: the name of the window.
fn made(item: &Item, of: &str) -> Outcome<Box<dyn IsMenuItem>> {
    if let Some(items) = &item.items {
        let menu = Submenu::new(&item.label, !item.disabled);
        for item in items {
            menu.append(&*made(item, of)?)?;
        }
        return Ok(Box::new(menu));
    }
    let role = item.role.as_deref().unwrap_or_default();
    if let Some(item) = of_role(role, &item.label) {
        return Ok(Box::new(item));
    }
    let own = ROLES.iter().find(|(name, _)| *name == role);
    let id = if own.is_some() {
        format!("{of}{BETWEEN}{BETWEEN}{role}")
    } else {
        format!("{of}{BETWEEN}{}", item.id)
    };
    let key = item.key.as_deref().map(str::parse).transpose()?;
    let label = match own {
        Some((_, name)) if item.label.is_empty() => name,
        _ => item.label.as_str(),
    };
    Ok(match item.checked {
        Some(checked) => Box::new(CheckMenuItem::with_id(
            id,
            label,
            !item.disabled,
            checked,
            key,
        )),
        None => Box::new(MenuItem::with_id(id, label, !item.disabled, key)),
    })
}

/// The menus of a window. A Mac has one place for them, and always the ones that every app has there.
pub fn menu(items: &[Item], of: &str) -> Outcome<Menu> {
    let menu = Menu::new();
    #[cfg(target_os = "macos")]
    menu.append(&own_of_mac()?)?;
    for item in items {
        menu.append(&*made(item, of)?)?;
    }
    #[cfg(target_os = "macos")]
    {
        // Without it there would be no keys for the clipboard
        if !items.iter().any(|item| item.has("copy")) {
            menu.append(&edit_of_mac()?)?;
        }
        menu.append(&Submenu::with_items(
            "Window",
            true,
            &[
                &PredefinedMenuItem::minimize(None),
                &PredefinedMenuItem::close_window(None),
            ],
        )?)?;
    }
    Ok(menu)
}
#[cfg(target_os = "macos")]
fn own_of_mac() -> Outcome<Submenu> {
    // The one that the system has ends the app without asking the pages, and what is not saved would be lost
    let quit = MenuItem::with_id("quit", "Quit", true, Some("CmdOrCtrl+Q".parse()?));
    let hide = PredefinedMenuItem::hide(None);
    Ok(Submenu::with_items("App", true, &[&hide, &quit])?)
}
#[cfg(target_os = "macos")]
fn edit_of_mac() -> Outcome<Submenu> {
    let items = [
        &PredefinedMenuItem::undo(None),
        &PredefinedMenuItem::redo(None),
        &PredefinedMenuItem::separator(),
        &PredefinedMenuItem::cut(None),
        &PredefinedMenuItem::copy(None),
        &PredefinedMenuItem::paste(None),
        &PredefinedMenuItem::select_all(None),
    ];
    let items = items.map(|item| item as &dyn IsMenuItem);
    Ok(Submenu::with_items("Edit", true, &items)?)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tray {
    pub tooltip: String,
    pub items: Vec<Item>,
    /// A PNG picture in the page, or that of the app.
    pub icon: Option<String>,
    /// On a Mac: only its form is shown, in the colour of the others.
    #[cfg(target_os = "macos")]
    pub is_template: bool,
    /// The app goes on when its last window is closed: the window is only hidden.
    pub stays: bool,
}
/// A key that works in every app.
#[derive(Deserialize)]
pub struct Shortcut {
    pub id: String,
    pub key: String,
}

/// What an app has only once. Nothing of it is made before a page asks for it.
#[derive(Default)]
pub struct Shared {
    tray: Option<TrayIcon>,
    pub stays: bool,
    keys: Option<GlobalHotKeyManager>,
    /// By the name of the window that asked.
    taken: HashMap<String, Vec<HotKey>>,
}
impl Shared {
    /// `picture`: width, height and the dots of the picture.
    pub fn set_tray(
        &mut self,
        tray: &Tray,
        of: &str,
        picture: Option<(u32, u32, Vec<u8>)>,
        news: &EventLoopProxy<News>,
    ) -> Outcome<()> {
        let menu = Menu::new();
        for item in &tray.items {
            menu.append(&*made(item, of)?)?;
        }
        self.tray = None;
        let mut builder = TrayIconBuilder::new()
            .with_id(of)
            .with_tooltip(&tray.tooltip)
            // As the systems do it: on Windows a click is for the app, and the other button for the menu
            .with_menu_on_left_click(cfg!(target_os = "macos"));
        if !tray.items.is_empty() {
            builder = builder.with_menu(Box::new(menu));
        }
        if let Some((width, height, dots)) = picture {
            let icon = Icon::from_rgba(dots, width, height)?;
            #[cfg(target_os = "macos")]
            if tray.is_template {
                builder = builder.with_icon_templated(icon);
            } else {
                builder = builder.with_icon(icon);
            }
            #[cfg(not(target_os = "macos"))]
            {
                builder = builder.with_icon(icon);
            }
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
                let _ = news.send_event(News::Chosen(format!(
                    "{}{BETWEEN}{BETWEEN}{TRAY}",
                    id.as_ref()
                )));
            }
        }));
        // A Linux without the library for this makes it panic
        let made = catch_unwind(AssertUnwindSafe(|| builder.build()));
        self.tray = Some(made.map_err(|_| "this system has no place for it")??);
        self.stays = tray.stays;
        Ok(())
    }
    pub fn remove_tray(&mut self) {
        self.tray = None;
        self.stays = false;
    }
    /// The window of this name is gone.
    pub fn forget(&mut self, of: &str, news: &EventLoopProxy<News>) {
        self.set_keys(&[], of, news);
        if self
            .tray
            .as_ref()
            .is_some_and(|tray| tray.id().as_ref() == of)
        {
            self.remove_tray();
        }
    }
    /// Those of a window take the place of the ones it had. Gives the ids of those that another app has, or that are none.
    pub fn set_keys(
        &mut self,
        shortcuts: &[Shortcut],
        of: &str,
        news: &EventLoopProxy<News>,
    ) -> Vec<String> {
        let had = self.taken.remove(of).unwrap_or_default();
        if let Some(keys) = &self.keys {
            for key in had {
                let _ = keys.unregister(key);
            }
        }
        if shortcuts.is_empty() {
            return vec![];
        }
        if self.keys.is_none() {
            self.keys = GlobalHotKeyManager::new().ok();
        }
        let mut refused = vec![];
        let mut taken = vec![];
        let mut ids = HashMap::new();
        for shortcut in shortcuts {
            let key = shortcut.key.parse::<HotKey>().ok();
            let key = key.filter(|key| {
                let keys = self.keys.as_ref();
                keys.is_some_and(|keys| keys.register(*key).is_ok())
            });
            match key {
                Some(key) => {
                    taken.push(key);
                    ids.insert(key.id(), format!("{of}{BETWEEN}{}", shortcut.id));
                }
                None => refused.push(shortcut.id.clone()),
            }
        }
        self.taken.insert(of.to_owned(), taken);
        listen_to_keys(ids, news);
        refused
    }
}
/// Adds to those that are known. A key that no window has any more tells nobody, for the system does not tell of it.
fn listen_to_keys(more: HashMap<u32, String>, news: &EventLoopProxy<News>) {
    use std::sync::{Mutex, Once, PoisonError};
    static IDS: Mutex<Option<HashMap<u32, String>>> = Mutex::new(None);
    static BEGUN: Once = Once::new();
    let mut ids = IDS.lock().unwrap_or_else(PoisonError::into_inner);
    ids.get_or_insert_default().extend(more);
    drop(ids);
    let news = news.clone();
    BEGUN.call_once(|| {
        GlobalHotKeyEvent::set_event_handler(Some(move |event: GlobalHotKeyEvent| {
            let ids = IDS.lock().unwrap_or_else(PoisonError::into_inner);
            let id = ids.as_ref().and_then(|ids| ids.get(&event.id()));
            if let Some(id) = id.filter(|_| event.state() == HotKeyState::Pressed) {
                let _ = news.send_event(News::Chosen(id.clone()));
            }
        }));
    });
}

/// Tells of what is chosen in all menus.
pub fn listen(news: EventLoopProxy<News>) {
    MenuEvent::set_event_handler(Some(std::sync::Arc::new(move |event: MenuEvent| {
        let _ = news.send_event(News::Chosen(event.id().as_ref().to_owned()));
    })));
}
