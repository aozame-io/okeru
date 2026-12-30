//! The menus that the system shows.
use std::error::Error;

#[cfg(target_os = "macos")]
use muda::accelerator::Accelerator;
use muda::{CheckMenuItem, IsMenuItem, Menu, MenuItem, Submenu};
#[cfg(target_os = "macos")]
use muda::{ContextMenu as _, PredefinedMenuItem};

#[cfg(target_os = "macos")]
use super::item::{FINDS, QUIT};
use super::item::{Item, Role, id_of};
#[cfg(target_os = "macos")]
use crate::app::texts::Text;
use crate::app::texts::Texts;
use crate::names::{AppName, WindowName};
#[cfg(target_os = "macos")]
use crate::window::find::Find;

pub(super) type Outcome<T> = Result<T, Box<dyn Error>>;

/// `of`: the name of the window.
pub(super) fn made(item: &Item, of: &WindowName, texts: &Texts) -> Outcome<Box<dyn IsMenuItem>> {
    if let Some(items) = &item.items {
        let menu = Submenu::new(item.label.as_ref(), !item.disabled);
        for item in items {
            menu.append(&*made(item, of, texts)?)?;
        }
        return Ok(Box::new(menu));
    }
    let label = match item.role.and_then(Role::own) {
        Some((_, text)) if item.label.as_ref().is_empty() => texts.say(text),
        _ => item.label.as_ref().to_owned(),
    };
    if let Some(line) = item.role.and_then(|role| role.of_system(&label)) {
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
pub fn plain(items: &[Item], of: &WindowName, texts: &Texts) -> Outcome<Menu> {
    let menu = Menu::new();
    for item in items {
        menu.append(&*made(item, of, texts)?)?;
    }
    Ok(menu)
}

/// The menus of a window. A Mac has one place for them, and always the ones that every app has there.
///
/// `app`: what the app is called. Only a Mac has it in a menu.
pub fn menu(items: &[Item], of: &WindowName, app: &AppName, texts: &Texts) -> Outcome<Menu> {
    #[cfg(not(target_os = "macos"))]
    let _ = app;
    let menu = Menu::new();
    #[cfg(target_os = "macos")]
    menu.append(&own_of_mac(app, texts)?)?;
    for item in items {
        menu.append(&*made(item, of, texts)?)?;
    }
    #[cfg(target_os = "macos")]
    {
        let finds = finds_of_mac(items, texts)?;
        let window = Submenu::with_items(
            texts.say(Text::Window),
            true,
            &[
                &PredefinedMenuItem::minimize(Some(&texts.say(Text::Minimize))),
                &PredefinedMenuItem::close_window(Some(&texts.say(Text::CloseWindow))),
            ],
        )?;
        // Without it there would be no keys for the clipboard
        let is_plain = !items.iter().any(|item| item.has(Role::Copy));
        let edit = if is_plain {
            edit_of_mac(texts)?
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
fn own_of_mac(app: &AppName, texts: &Texts) -> Outcome<Submenu> {
    // The one that the system has ends the app without asking the pages, and what is not saved would be lost
    let quit = MenuItem::with_id(
        QUIT,
        texts.say(Text::Quit),
        true,
        Some("CmdOrCtrl+Q".parse()?),
    );
    let hide = PredefinedMenuItem::hide(Some(&texts.say_of(Text::Hide, app)));
    Ok(Submenu::with_items("App", true, &[&hide, &quit])?)
}

/// To look for words in the page: those for which the app has no line and no key itself.
#[cfg(target_os = "macos")]
fn finds_of_mac(items: &[Item], texts: &Texts) -> Outcome<Vec<MenuItem>> {
    let mut finds = vec![];
    for (id, text, key, find) in FINDS {
        let key: Accelerator = key.parse()?;
        let is_there = items
            .iter()
            .any(|item| item.has_key(&key) || (find == Find::Open && item.has(Role::Find)));
        if !is_there {
            finds.push(MenuItem::with_id(id, texts.say(text), true, Some(key)));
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
fn edit_of_mac(texts: &Texts) -> Outcome<Submenu> {
    let say = |text| texts.say(text);
    let items = [
        &PredefinedMenuItem::undo(Some(&say(Text::Undo))),
        &PredefinedMenuItem::redo(Some(&say(Text::Redo))),
        &PredefinedMenuItem::separator(),
        &PredefinedMenuItem::cut(Some(&say(Text::Cut))),
        &PredefinedMenuItem::copy(Some(&say(Text::Copy))),
        &PredefinedMenuItem::paste(Some(&say(Text::Paste))),
        &PredefinedMenuItem::select_all(Some(&say(Text::SelectAll))),
        &PredefinedMenuItem::separator(),
    ];
    let items = items.map(|item| item as &dyn IsMenuItem);
    Ok(Submenu::with_items(say(Text::Edit), true, &items)?)
}
