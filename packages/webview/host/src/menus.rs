//! The menus of a window, the picture beside the clock and the keys that work everywhere, as the page asks for them.
pub mod badge;
#[cfg(target_os = "macos")]
pub mod dock;
#[cfg(windows)]
pub mod jump_list;
#[cfg(not(windows))]
pub mod recent;
#[cfg(target_os = "macos")]
pub mod services;
#[cfg(target_os = "macos")]
pub mod symbolic;
#[cfg(target_os = "linux")]
pub mod tray;

use std::collections::HashMap;
use std::error::Error;
use std::panic::{AssertUnwindSafe, catch_unwind};

use global_hotkey::hotkey::HotKey;
use global_hotkey::{GlobalHotKeyEvent, GlobalHotKeyManager, HotKeyState};
#[cfg(target_os = "macos")]
use muda::accelerator::Accelerator;
use muda::{
    CheckMenuItem, ContextMenu, IsMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu,
};
use serde::{Deserialize, Serialize};
use tao::event_loop::EventLoopProxy;
use tray_icon::{Icon, MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};

use crate::names::{ItemId, Keys, Label, PageAddress, WindowName};
use crate::window::News;
#[cfg(target_os = "macos")]
use crate::window::find::Find;

type Outcome<T> = Result<T, Box<dyn Error>>;

/// A line of a menu.
#[derive(Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Item {
    /// What the page knows it by.
    pub id: ItemId,
    pub label: Label,
    /// Such as `CmdOrCtrl+N`.
    pub key: Option<Keys>,
    /// What the system does itself.
    pub role: Option<Role>,
    /// Whether there is a mark at it. Without this there never is.
    pub checked: Option<bool>,
    pub disabled: bool,
    /// Those of a menu in the menu.
    pub items: Option<Vec<Self>>,
}
impl Item {
    /// Also in the menus in it.
    #[cfg(target_os = "macos")]
    fn has(&self, role: Role) -> bool {
        let inside = self.items.iter().flatten().any(|item| item.has(role));
        inside || self.role == Some(role)
    }
    #[cfg(target_os = "macos")]
    fn has_key(&self, key: &Accelerator) -> bool {
        let inside = self.items.iter().flatten().any(|item| item.has_key(key));
        let own = self.key.as_ref().and_then(|own| own.as_ref().parse().ok());
        inside || own.as_ref() == Some(key)
    }
}

/// What a line does without the page. The same words as in `MenuLine` in `src/page/system.ts`.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Role {
    Close,
    Copy,
    Cut,
    /// Words in the page.
    Find,
    Fullscreen,
    Minimize,
    Paste,
    Quit,
    Redo,
    SelectAll,
    /// A line between others.
    Separator,
    Undo,
}
impl Role {
    /// Those that a line is made for here, by the word in the id of that line, and how it is called unless the page has another word.
    const OWN: [(Self, &str, &str); 11] = [
        (Self::Close, "close", "Close"),
        (Self::Copy, "copy", "Copy"),
        (Self::Cut, "cut", "Cut"),
        (Self::Find, "find", "Find…"),
        (Self::Fullscreen, "fullscreen", "Full Screen"),
        (Self::Minimize, "minimize", "Minimize"),
        (Self::Paste, "paste", "Paste"),
        (Self::Quit, "quit", "Quit"),
        (Self::Redo, "redo", "Redo"),
        (Self::SelectAll, "selectAll", "Select All"),
        (Self::Undo, "undo", "Undo"),
    ];
    fn own(self) -> Option<(&'static str, &'static str)> {
        let own = Self::OWN.iter().find(|(role, ..)| *role == self);
        own.map(|(_, word, label)| (*word, *label))
    }
    /// Those that the system does. To close and to quit ask the page first, wherever they are.
    fn of_system(self, label: &str) -> Option<PredefinedMenuItem> {
        let text = Some(label).filter(|label| !label.is_empty());
        match self {
            Self::Separator => Some(PredefinedMenuItem::separator()),
            _ if cfg!(target_os = "linux") => None,
            Self::Copy => Some(PredefinedMenuItem::copy(text)),
            Self::Cut => Some(PredefinedMenuItem::cut(text)),
            Self::Paste => Some(PredefinedMenuItem::paste(text)),
            Self::Redo => Some(PredefinedMenuItem::redo(text)),
            Self::SelectAll => Some(PredefinedMenuItem::select_all(text)),
            Self::Undo => Some(PredefinedMenuItem::undo(text)),
            Self::Close | Self::Find | Self::Fullscreen | Self::Minimize | Self::Quit => None,
        }
    }
}

/// What the person has chosen.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Chosen {
    /// In the menu that every app of a Mac has.
    Quit,
    /// In the menu of its icon in the Dock.
    #[cfg(target_os = "macos")]
    Page(String),
    /// The keys for it are there in every app of a Mac, whatever its menus are. It is for the window in front.
    #[cfg(target_os = "macos")]
    Find(Find),
    Of(WindowName, What),
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum What {
    /// A line of the page, or one of its keys.
    Line(ItemId),
    /// What the window does itself where the system does not.
    Does(Role),
    /// The picture beside the clock was clicked itself.
    Tray,
}
/// The systems know a line only by a text, and tell of the menus of all windows in one place. The name of the window stands before the
/// id that the page gave, and two of these before what is not of the page.
const BETWEEN: char = ' ';
const QUIT: &str = "quit";
/// No window is called so, and the address of a page of the app comes after it.
#[cfg(target_os = "macos")]
pub const PAGE: &str = "page:";
/// The id, the word and the key of each.
#[cfg(target_os = "macos")]
const FINDS: [(&str, &str, &str, Find); 3] = [
    ("find", "Find…", "CmdOrCtrl+F", Find::Open),
    ("find-next", "Find Next", "CmdOrCtrl+G", Find::Next),
    (
        "find-previous",
        "Find Previous",
        "CmdOrCtrl+Shift+G",
        Find::Previous,
    ),
];
fn id_of(of: &WindowName, item: &Item) -> String {
    match item.role.and_then(Role::own) {
        Some((word, _)) => format!("{of}{BETWEEN}{BETWEEN}{word}"),
        None => format!("{of}{BETWEEN}{}", item.id.as_ref()),
    }
}
impl Chosen {
    /// The id of a line, as the system gives it back.
    fn read(id: &str) -> Option<Self> {
        if id == QUIT {
            return Some(Self::Quit);
        }
        #[cfg(target_os = "macos")]
        if let Some(page) = id.strip_prefix(PAGE) {
            return Some(Self::Page(page.to_owned()));
        }
        #[cfg(target_os = "macos")]
        if let Some((_, _, _, find)) = FINDS.iter().find(|(own, ..)| *own == id) {
            return Some(Self::Find(*find));
        }
        let (of, what) = id.split_once(BETWEEN)?;
        let what = match what.strip_prefix(BETWEEN) {
            Some(word) => {
                let own = Role::OWN.iter().find(|(_, own, _)| *own == word);
                What::Does(own.map(|(role, ..)| *role)?)
            }
            None => What::Line(what.to_owned().try_into().ok()?),
        };
        Some(Self::Of(WindowName::given(of), what))
    }
}

/// `of`: the name of the window.
fn made(item: &Item, of: &WindowName) -> Outcome<Box<dyn IsMenuItem>> {
    if let Some(items) = &item.items {
        let menu = Submenu::new(item.label.as_ref(), !item.disabled);
        for item in items {
            menu.append(&*made(item, of)?)?;
        }
        return Ok(Box::new(menu));
    }
    if let Some(line) = item
        .role
        .and_then(|role| role.of_system(item.label.as_ref()))
    {
        return Ok(Box::new(line));
    }
    let id = id_of(of, item);
    let key = item.key.as_ref().map(|key| key.as_ref().parse());
    let key = key.transpose()?;
    // As the keys that the system gives to its own lines
    #[cfg(target_os = "macos")]
    let key = match key {
        None if item.role == Some(Role::Find) => Some(FINDS[0].2.parse()?),
        key => key,
    };
    let label = match item.role.and_then(Role::own) {
        Some((_, label)) if item.label.as_ref().is_empty() => label,
        _ => item.label.as_ref(),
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

/// A menu of its own, with nothing but these.
pub fn plain(items: &[Item], of: &WindowName) -> Outcome<Menu> {
    let menu = Menu::new();
    for item in items {
        menu.append(&*made(item, of)?)?;
    }
    Ok(menu)
}
/// The menus of a window. A Mac has one place for them, and always the ones that every app has there.
pub fn menu(items: &[Item], of: &WindowName) -> Outcome<Menu> {
    let menu = Menu::new();
    #[cfg(target_os = "macos")]
    menu.append(&own_of_mac()?)?;
    for item in items {
        menu.append(&*made(item, of)?)?;
    }
    #[cfg(target_os = "macos")]
    {
        let finds = finds_of_mac(items)?;
        let window = Submenu::with_items(
            "Window",
            true,
            &[
                &PredefinedMenuItem::minimize(None),
                &PredefinedMenuItem::close_window(None),
            ],
        )?;
        // Without it there would be no keys for the clipboard
        let is_plain = !items.iter().any(|item| item.has(Role::Copy));
        let edit = if is_plain {
            edit_of_mac()?
        } else {
            window.clone()
        };
        for find in &finds {
            edit.append(find)?;
        }
        if is_plain {
            menu.append(&edit)?;
        }
        menu.append(&window)?;
        // The menus are in the words of the app, so these are there only for their keys
        if !is_plain {
            hide_last(&menu, finds.len());
        }
    }
    Ok(menu)
}
#[cfg(target_os = "macos")]
fn own_of_mac() -> Outcome<Submenu> {
    // The one that the system has ends the app without asking the pages, and what is not saved would be lost
    let quit = MenuItem::with_id(QUIT, "Quit", true, Some("CmdOrCtrl+Q".parse()?));
    let hide = PredefinedMenuItem::hide(None);
    Ok(Submenu::with_items("App", true, &[&hide, &quit])?)
}
/// To look for words in the page: those for which the app has no line and no key itself.
#[cfg(target_os = "macos")]
fn finds_of_mac(items: &[Item]) -> Outcome<Vec<MenuItem>> {
    let mut finds = vec![];
    for (id, word, key, find) in FINDS {
        let key: Accelerator = key.parse()?;
        let is_there = items
            .iter()
            .any(|item| item.has_key(&key) || (find == Find::Open && item.has(Role::Find)));
        if !is_there {
            finds.push(MenuItem::with_id(id, word, true, Some(key)));
        }
    }
    Ok(finds)
}
/// Hides so many lines at the end of the last menu. Their keys go on.
#[cfg(target_os = "macos")]
fn hide_last(menu: &Menu, count: usize) {
    use objc2::msg_send;
    use objc2::runtime::AnyObject;
    let menu: *mut AnyObject = menu.ns_menu().cast();
    // SAFETY: the menu is there, and all of it gives and takes what is written here. There are as many lines as were just put there.
    unsafe {
        let menus: usize = msg_send![menu, numberOfItems];
        let last: *mut AnyObject = msg_send![menu, itemAtIndex: menus - 1];
        let last: *mut AnyObject = msg_send![last, submenu];
        let lines: usize = msg_send![last, numberOfItems];
        for at in lines - count..lines {
            let line: *mut AnyObject = msg_send![last, itemAtIndex: at];
            let () = msg_send![line, setHidden: true];
            let () = msg_send![line, setAllowsKeyEquivalentWhenHidden: true];
        }
    }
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
        &PredefinedMenuItem::separator(),
    ];
    let items = items.map(|item| item as &dyn IsMenuItem);
    Ok(Submenu::with_items("Edit", true, &items)?)
}

/// Opens in the window, as the menu of the other mouse button.
#[derive(Deserialize)]
pub struct Popup {
    pub items: Vec<Item>,
    /// Where in the page, in the dots of the page. Without it, it is where the mouse is.
    pub at: Option<(f64, f64)>,
}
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
/// A key that works in every app.
#[derive(Deserialize)]
pub struct Shortcut {
    pub id: ItemId,
    pub key: Keys,
}

/// What is known of a key before it is taken. The same words as in `../../src/page/given.ts`.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum KeyState {
    Free,
    Taken,
    /// Nobody is known to have it, but the system does not tell of all.
    Unknown,
    /// There is no such key, or the system has no keys that work everywhere.
    Unusable,
}
impl KeyState {
    /// A Mac lets many apps have the same key, and says so only if each of them wants it for itself alone.
    const NOBODY_HAS_IT: Self = if cfg!(target_os = "macos") {
        Self::Unknown
    } else {
        Self::Free
    };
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
        self.make_tray(tray, of, picture, news)?;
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
        gtk::glib::timeout_add_local_once(tray::SETTLED, move || {
            let _ = news.send_event(News::LookAtTray(which));
        });
    }
    /// Makes the tray again if the desktop does not know of it. `which`: only if there was no other since.
    #[cfg(target_os = "linux")]
    pub fn look_at_tray(&mut self, which: u32, news: &EventLoopProxy<News>) {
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
        let _ = self.make_tray(&made.tray, &made.of, made.picture.clone(), news);
        self.made = Some(made);
        self.look_later(news);
    }
    fn make_tray(
        &mut self,
        tray: &Tray,
        of: &WindowName,
        picture: Option<Picture>,
        news: &EventLoopProxy<News>,
    ) -> Outcome<()> {
        let menu = plain(&tray.items, of)?;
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
    fn begin_keys(&mut self) {
        if self.keys.is_none() && have_keys() {
            self.keys = GlobalHotKeyManager::new().ok();
        }
    }
    /// Whether the window of this name could have the key. Those that it has are free for it, as `set_keys` gives them back first.
    pub fn look_at_key(&mut self, key: &Keys, of: &WindowName) -> KeyState {
        let Ok(key) = key.as_ref().parse::<HotKey>() else {
            return KeyState::Unusable;
        };
        #[cfg(target_os = "macos")]
        if symbolic::has(&key) {
            return KeyState::Taken;
        }
        // The system is not asked for these: to give one back would take it from the window that has it
        let mut all = self.taken.iter();
        if let Some((window, _)) = all.find(|(_, keys)| keys.contains(&key)) {
            return if window == of {
                KeyState::NOBODY_HAS_IT
            } else {
                KeyState::Taken
            };
        }
        self.begin_keys();
        let Some(keys) = &self.keys else {
            return KeyState::Unusable;
        };
        match keys.register(key) {
            Ok(()) => {
                let _ = keys.unregister(key);
                KeyState::NOBODY_HAS_IT
            }
            Err(global_hotkey::Error::AlreadyRegistered(_)) => KeyState::Taken,
            Err(_) => KeyState::Unusable,
        }
    }
    /// Those of a window take the place of the ones it had. Gives the ids of those that another app has, or that are none.
    pub fn set_keys(
        &mut self,
        shortcuts: &[Shortcut],
        of: &WindowName,
        news: &EventLoopProxy<News>,
    ) -> Vec<ItemId> {
        let had = self.taken.remove(of).unwrap_or_default();
        if let Some(keys) = &self.keys {
            for key in had {
                let _ = keys.unregister(key);
            }
        }
        if shortcuts.is_empty() {
            return vec![];
        }
        self.begin_keys();
        let mut refused = vec![];
        let mut taken = vec![];
        let mut ids = HashMap::new();
        for shortcut in shortcuts {
            let key = shortcut.key.as_ref().parse::<HotKey>().ok();
            let key = key.filter(|key| {
                let keys = self.keys.as_ref();
                keys.is_some_and(|keys| keys.register(*key).is_ok())
            });
            match key {
                Some(key) => {
                    taken.push(key);
                    let what = What::Line(shortcut.id.clone());
                    ids.insert(key.id(), Chosen::Of(of.clone(), what));
                }
                None => refused.push(shortcut.id.clone()),
            }
        }
        self.taken.insert(of.clone(), taken);
        listen_to_keys(ids, news);
        refused
    }
}
/// Only X11 has them on Linux. Without it, the library says that every key was had, and none of them would ever tell.
fn have_keys() -> bool {
    #[cfg(target_os = "linux")]
    {
        use gtk::gdk::prelude::DisplayExtManual;
        let display = gtk::gdk::Display::default();
        display.is_some_and(|display| display.backend().is_x11())
    }
    #[cfg(not(target_os = "linux"))]
    true
}
/// Adds to those that are known. A key that no window has any more tells nobody, for the system does not tell of it.
fn listen_to_keys(more: HashMap<u32, Chosen>, news: &EventLoopProxy<News>) {
    use std::sync::{Mutex, Once, PoisonError};
    static IDS: Mutex<Option<HashMap<u32, Chosen>>> = Mutex::new(None);
    static BEGUN: Once = Once::new();
    let mut ids = IDS.lock().unwrap_or_else(PoisonError::into_inner);
    ids.get_or_insert_default().extend(more);
    drop(ids);
    let news = news.clone();
    BEGUN.call_once(|| {
        GlobalHotKeyEvent::set_event_handler(Some(move |event: GlobalHotKeyEvent| {
            let ids = IDS.lock().unwrap_or_else(PoisonError::into_inner);
            let chosen = ids.as_ref().and_then(|ids| ids.get(&event.id()));
            if let Some(chosen) = chosen.filter(|_| event.state() == HotKeyState::Pressed) {
                let _ = news.send_event(News::Chosen(chosen.clone()));
            }
        }));
    });
}

/// Tells of what is chosen in all menus.
pub fn listen(news: EventLoopProxy<News>) {
    MenuEvent::set_event_handler(Some(std::sync::Arc::new(move |event: MenuEvent| {
        if let Some(chosen) = Chosen::read(event.id().as_ref()) {
            let _ = news.send_event(News::Chosen(chosen));
        }
    })));
}

/// Most desktops draw no background of the bar. The color of the window (`background_color` of the page) would lie behind it, and words in the
/// color of the desktop could not be read on it.
#[cfg(target_os = "linux")]
pub fn color(bar: &gtk::MenuBar) {
    use gtk::prelude::*;
    let own = gtk::CssProvider::new();
    if own
        .load_from_data(b"menubar { background-color: @theme_bg_color; }")
        .is_ok()
    {
        bar.style_context()
            .add_provider(&own, gtk::STYLE_PROVIDER_PRIORITY_FALLBACK);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_line_is_known_again_by_its_id() {
        let of = WindowName::given("WindowId(1)");
        let again = |item: &Item| Chosen::read(&id_of(&of, item));
        let own = Item {
            id: String::from("menu-1 a").try_into().unwrap(),
            ..Item::default()
        };
        let line = What::Line(own.id.clone());
        assert_eq!(again(&own), Some(Chosen::Of(of.clone(), line)));
        for (role, word, _) in Role::OWN {
            assert_eq!(
                serde_json::from_str::<Role>(&format!("{word:?}")).unwrap(),
                role
            );
            let item = Item {
                role: Some(role),
                ..Item::default()
            };
            assert_eq!(again(&item), Some(Chosen::Of(of.clone(), What::Does(role))));
        }
        assert_eq!(Chosen::read(QUIT), Some(Chosen::Quit));
        assert_eq!(Chosen::read("WindowId(1)  tray"), None);
        // The page cannot give a line an id by which it would be another one
        ItemId::try_from(String::from(" quit")).unwrap_err();
    }
}
