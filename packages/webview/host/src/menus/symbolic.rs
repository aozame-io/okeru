//! The keys that macOS itself uses, such as those of Spotlight and of the pictures of the screen, as the person has set them. An app
//! can take them without an error, so they have to be looked at apart.
use std::ptr::null_mut;

use global_hotkey::hotkey::{HotKey, Modifiers};
use objc2::rc::Retained;
use objc2_foundation::{NSArray, NSDictionary, NSNumber, NSString, ns_string};
use tao::keyboard::KeyCode;

type All = NSArray<NSDictionary<NSString, NSNumber>>;

#[link(name = "Carbon", kind = "framework")]
unsafe extern "C" {
    /// Gives an array that the caller has to let go of. Only for the first thread.
    fn CopySymbolicHotKeys(all: *mut *mut All) -> i32;
}

/// As Carbon has them.
const HELD: [(Modifiers, isize); 4] = [
    (Modifiers::META, 1 << 8),
    (Modifiers::SHIFT, 1 << 9),
    (Modifiers::ALT, 1 << 11),
    (Modifiers::CONTROL, 1 << 12),
];
/// The `fn` key. No app can ask for it, so `fn+Ctrl+F` of the system leaves `Ctrl+F` to the apps.
const FN: isize = 1 << 17;
const ALL_HELD: isize = (1 << 8) | (1 << 9) | (1 << 11) | (1 << 12) | FN;
/// These have the mark of `fn` whether it is held or not, as do those from F1 on.
const ALWAYS_WITH_FN: [&str; 10] = [
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "Delete",
    "End",
    "Help",
    "Home",
    "PageDown",
    "PageUp",
];

/// Whether the system does something at this key. Only on the first thread.
pub fn has(key: &HotKey) -> bool {
    let mut all = null_mut();
    // SAFETY: it writes an array or nothing, which is then ours. A `CFArray` of `CFDictionary`s is the same as the type here.
    let all = unsafe {
        let _ = CopySymbolicHotKeys(&raw mut all);
        Retained::from_raw(all)
    };
    all.is_some_and(|all| {
        all.iter().any(|one| {
            let number = |name| one.objectForKey(name).map(|number| number.as_isize());
            let its_held = number(ns_string!("kHISymbolicHotKeyModifiers"));
            number(ns_string!("kHISymbolicHotKeyEnabled")) == Some(1)
                && its_held.is_some_and(|its| is_held(key, its))
                && number(ns_string!("kHISymbolicHotKeyCode")).is_some_and(|code| is_at(key, code))
        })
    })
}

/// Whether the keys that are held with it are these.
fn is_held(key: &HotKey, its: isize) -> bool {
    let held = HELD.iter().filter(|(one, _)| key.mods.contains(*one));
    let held: isize = held.map(|(_, bit)| bit).sum();
    let name = key.key.to_string();
    let is_f = name
        .strip_prefix('F')
        .is_some_and(|number| number.parse::<u8>().is_ok());
    let its = if is_f || ALWAYS_WITH_FN.contains(&name.as_str()) {
        its & !FN
    } else {
        its
    };
    its & ALL_HELD == held
}

/// Whether the key is the one that the system knows by this number.
fn is_at(key: &HotKey, code: isize) -> bool {
    // Both libraries call the keys what the web calls them
    u32::try_from(code)
        .is_ok_and(|code| KeyCode::from_scancode(code).to_string() == key.key.to_string())
}

#[cfg(test)]
mod tests;
