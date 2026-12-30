//! The lines of a menu, as the page writes them, and which one was chosen.
use muda::PredefinedMenuItem;
#[cfg(target_os = "macos")]
use muda::accelerator::Accelerator;
use serde::Deserialize;

use crate::app::texts::Text;
use crate::names::{ItemId, Keys, Label, WindowName};
#[cfg(target_os = "macos")]
use crate::window::find::Find;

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
    pub(super) fn has(&self, role: Role) -> bool {
        let inside = self.items.iter().flatten().any(|item| item.has(role));
        inside || self.role == Some(role)
    }

    #[cfg(target_os = "macos")]
    pub(super) fn has_key(&self, key: &Accelerator) -> bool {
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
    /// Those that a line is made for here, by the word in its id, and how it is called unless the page has another word for it.
    pub(super) const OWN: [(Self, &str, Text); 11] = [
        (Self::Close, "close", Text::Close),
        (Self::Copy, "copy", Text::Copy),
        (Self::Cut, "cut", Text::Cut),
        (Self::Find, "find", Text::Find),
        (Self::Fullscreen, "fullscreen", Text::Fullscreen),
        (Self::Minimize, "minimize", Text::Minimize),
        (Self::Paste, "paste", Text::Paste),
        (Self::Quit, "quit", Text::Quit),
        (Self::Redo, "redo", Text::Redo),
        (Self::SelectAll, "selectAll", Text::SelectAll),
        (Self::Undo, "undo", Text::Undo),
    ];

    pub(super) fn own(self) -> Option<(&'static str, Text)> {
        let own = Self::OWN.iter().find(|(role, ..)| *role == self);
        own.map(|(_, word, text)| (*word, *text))
    }

    /// Those that the system does. To close and to quit ask the page first, wherever they are.
    pub(super) fn of_system(self, label: &str) -> Option<PredefinedMenuItem> {
        let text = Some(label);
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
pub(super) const BETWEEN: char = ' ';
pub(super) const QUIT: &str = "quit";
/// No window is called so, and the address of a page of the app comes after it.
#[cfg(target_os = "macos")]
pub const PAGE: &str = "page:";
/// The id, the text and the key of each.
#[cfg(target_os = "macos")]
pub(super) const FINDS: [(&str, Text, &str, Find); 3] = [
    ("find", Text::Find, "CmdOrCtrl+F", Find::Open),
    ("find-next", Text::FindNext, "CmdOrCtrl+G", Find::Next),
    (
        "find-previous",
        Text::FindPrevious,
        "CmdOrCtrl+Shift+G",
        Find::Previous,
    ),
];

pub(super) fn id_of(of: &WindowName, item: &Item) -> String {
    match item.role.and_then(Role::own) {
        Some((word, _)) => format!("{of}{BETWEEN}{BETWEEN}{word}"),
        None => format!("{of}{BETWEEN}{}", item.id.as_ref()),
    }
}

impl Chosen {
    /// The id of a line, as the system gives it back.
    pub(super) fn read(id: &str) -> Option<Self> {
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
