//! The keys that work everywhere.
use std::collections::HashMap;

use global_hotkey::GlobalHotKeyManager;
use global_hotkey::hotkey::HotKey;
#[cfg(target_os = "linux")]
use gtk::gdk;
use serde::{Deserialize, Serialize};
use tao::event_loop::EventLoopProxy;

use super::Shared;
use crate::menus::item::{Chosen, What};
use crate::menus::listen_to_keys;
#[cfg(target_os = "macos")]
use crate::menus::symbolic;
use crate::names::{ItemId, Keys, WindowName};
use crate::window::News;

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

/// Only X11 has them on Linux. Without it, the library says that every key was had, and none of them would ever tell.
fn have_keys() -> bool {
    #[cfg(target_os = "linux")]
    {
        use gtk::gdk::prelude::DisplayExtManual as _;
        let display = gdk::Display::default();
        display.is_some_and(|display| display.backend().is_x11())
    }
    #[cfg(not(target_os = "linux"))]
    true
}

impl Shared {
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
