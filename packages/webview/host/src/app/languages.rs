//! Which text goes to whom. `packages/core/src/languages.ts` chooses in the same way while the app is built and in the page, and
//! `tests/languages.json` has what both have to say.
use std::collections::BTreeMap;

use serde::Deserialize;

use crate::names::{Language, Phrase};

/// A text for everyone, or one for each language.
#[derive(Clone, Deserialize)]
#[serde(untagged)]
pub enum Localized {
    One(Phrase),
    Each(BTreeMap<Language, Phrase>),
}

/// The language and how it is written: Chinese as in Taiwan is not read as easily where it is written as in China.
#[derive(Eq, PartialEq)]
pub(super) struct Form {
    language: String,
    script: String,
}

impl Form {
    pub(super) fn of(tag: &str) -> Self {
        // A page may say `ja_JP`
        let mut parts = tag.split(['-', '_']).map(str::to_lowercase);
        let language = parts.next().unwrap_or_default();
        let rest: Vec<_> = parts.collect();
        let has = |places: &[&str]| rest.iter().any(|part| places.contains(&part.as_str()));
        let said = rest.iter().find(|part| {
            part.len() == 4 && part.bytes().all(|letter| letter.is_ascii_alphabetic())
        });
        let script = match said {
            Some(script) => script.clone(),
            None if language != "zh" => String::new(),
            None if has(&["tw", "hk", "mo"]) => "hant".into(),
            None => "hans".into(),
        };
        Self { language, script }
    }
}

/// The one of `all` that a person with the language `wanted` reads best. Nothing where they are all of other languages.
pub fn best_of<T: Copy>(all: &[(&str, T)], wanted: &str) -> Option<T> {
    let first = |fits: &dyn Fn(&str) -> bool| {
        let found = all.iter().find(|(tag, _)| fits(tag));
        found.map(|(_, text)| *text)
    };
    let form = Form::of(wanted);
    first(&|tag| tag.eq_ignore_ascii_case(wanted))
        .or_else(|| first(&|tag| tag.eq_ignore_ascii_case(&form.language)))
        .or_else(|| first(&|tag| Form::of(tag) == form))
        .or_else(|| first(&|tag| Form::of(tag).language == form.language))
}

#[cfg(test)]
mod tests;
