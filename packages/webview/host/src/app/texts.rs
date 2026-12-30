//! What the window says itself: in the words of whoever makes the app (`texts` in `okeru.json`), or else in those that lie beside this.
//! It is in the language of the system, until the page says that it goes on in another one.
mod english;
mod japanese;
mod simplified;
mod traditional;

use std::collections::HashMap;
use std::sync::Mutex;

use serde::Deserialize;

use super::languages::{Form, Localized, best_of};
use super::locked::locked;
#[cfg(any(target_os = "macos", test))]
use crate::names::AppName;
use crate::names::Language;

/// The same names as in `src/texts.ts`, which says where each is shown.
#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Text {
    AddApp,
    AlreadyOpen,
    Cancel,
    Changed,
    Close,
    CloseWindow,
    Copy,
    Crashed,
    Cut,
    Edit,
    Find,
    FindNext,
    FindPrevious,
    Frozen,
    Fullscreen,
    Hide,
    Minimize,
    OpenAgain,
    Paste,
    Quit,
    Recent,
    Redo,
    Reload,
    SelectAll,
    TurnOn,
    Undo,
    Unsaved,
    Wait,
    Window,
    Working,
}

pub type Given = HashMap<Text, Localized>;

type Own = fn(Text) -> &'static str;
const OWN: [(&str, Own); 4] = [
    ("en", english::text),
    ("ja", japanese::text),
    ("zh-Hans", simplified::text),
    ("zh-Hant", traditional::text),
];

pub struct Texts {
    given: Given,
    system: Language,
    page: Mutex<Language>,
}

impl Texts {
    pub fn new(given: Given, system: Language) -> Self {
        Self {
            given,
            system,
            page: Mutex::default(),
        }
    }

    pub fn language(&self) -> Language {
        let page = locked(&self.page).clone();
        if page.as_ref().is_empty() {
            self.system.clone()
        } else {
            page
        }
    }

    /// The page goes on in this one, or in that of the system when it is empty. Whether that is another one than before.
    pub fn go_on_in(&self, language: Language) -> bool {
        let before = self.language();
        *locked(&self.page) = language;
        self.language() != before
    }

    /// What the maker of the app has written goes before what is said here, and English is for all others.
    pub fn say(&self, text: Text) -> String {
        let each = match self.given.get(&text) {
            Some(Localized::One(phrase)) => return phrase.as_ref().to_owned(),
            Some(Localized::Each(each)) => Some(each),
            None => None,
        };
        let mut all: Vec<(&str, &str)> = each
            .into_iter()
            .flatten()
            .map(|(tag, phrase)| (tag.as_ref(), phrase.as_ref()))
            .collect();
        let written: Vec<_> = all.iter().map(|(tag, _)| Form::of(tag)).collect();
        let rest = OWN.iter().filter(|(tag, _)| {
            let form = Form::of(tag);
            !written.contains(&form)
        });
        all.extend(rest.map(|(tag, own)| (*tag, own(text))));
        best_of(&all, self.language().as_ref())
            .or_else(|| best_of(&all, "en"))
            .unwrap_or_default()
            .to_owned()
    }

    /// With the name of the app in it.
    #[cfg(any(target_os = "macos", test))]
    #[expect(
        clippy::literal_string_with_formatting_args,
        reason = "it is what the maker of the app writes"
    )]
    pub fn say_of(&self, text: Text, app: &AppName) -> String {
        self.say(text).replace("{app}", app.as_ref())
    }

    /// With the name of a file in it.
    #[expect(
        clippy::literal_string_with_formatting_args,
        reason = "it is what the maker of the app writes"
    )]
    pub fn say_of_file(&self, text: Text, file: &str) -> String {
        self.say(text).replace("{file}", file)
    }
}

#[cfg(test)]
mod tests;
