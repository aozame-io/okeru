//! The menus of a window, the picture beside the clock and the keys that work everywhere, as the page asks for them.
pub mod badge;
#[cfg(target_os = "macos")]
pub mod dock;
mod item;
#[cfg(windows)]
pub mod jump_list;
mod made;
#[cfg(not(windows))]
pub mod recent;
#[cfg(target_os = "macos")]
pub mod services;
mod shared;
#[cfg(target_os = "macos")]
pub mod symbolic;
#[cfg(target_os = "linux")]
pub mod tray;
use std::collections::HashMap;

use global_hotkey::{GlobalHotKeyEvent, HotKeyState};
#[cfg(target_os = "macos")]
pub use item::PAGE;
pub use item::{Chosen, Item, Role, What};
pub use made::{menu, plain};
use muda::MenuEvent;
use serde::Deserialize;
pub use shared::{Shared, Shortcut, Tray, WhenClosed};
use tao::event_loop::EventLoopProxy;

use crate::window::News;

/// Opens in the window, as the menu of the other mouse button.
#[derive(Deserialize)]
pub struct Popup {
    pub items: Vec<Item>,
    /// Where in the page, in the dots of the page. Without it, it is where the mouse is.
    pub at: Option<(f64, f64)>,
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
mod tests;
