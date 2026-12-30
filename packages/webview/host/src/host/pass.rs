//! Whether a question comes from the page itself, and whether it has been here before.
use std::collections::VecDeque;
use std::hash::{BuildHasher as _, Hasher as _, RandomState};
use std::sync::{Mutex, MutexGuard};

use wry::http::{HeaderValue, Request, StatusCode};

use super::answer::{Answer, answer};
use crate::app::locked::locked;

/// The word that only the page itself was given. A frame of another site in the page does not know it.
pub struct Pass(String);

impl Pass {
    /// Another one for each window. Nobody can guess it: `RandomState` begins with numbers from the system.
    pub fn new() -> Self {
        let some = || RandomState::new().build_hasher().finish();
        Self(format!("{:016x}{:016x}", some(), some()))
    }

    /// For the page.
    pub fn word(&self) -> &str {
        &self.0
    }

    pub fn is_with(&self, request: &Request<Vec<u8>>) -> bool {
        let given = request.headers().get(PASS);
        given.is_some_and(|given| given.as_bytes() == self.0.as_bytes())
    }
}

/// The header that has it.
const PASS: &str = "x-okeru";

/// What a page has asked last, and what it was told, for it asks once more when the answer has not come.
#[derive(Default)]
pub struct Once(Mutex<VecDeque<(HeaderValue, Option<Answer>)>>);

impl Once {
    /// How many are kept: far more than there are in the moment after which the page asks again.
    const LAST: usize = 500;
    /// How long an answer may be that is kept.
    const SHORT: usize = 1000;

    fn number(request: &Request<Vec<u8>>) -> Option<&HeaderValue> {
        request.headers().get("x-okeru-number")
    }

    fn last(&self) -> MutexGuard<'_, VecDeque<(HeaderValue, Option<Answer>)>> {
        locked(&self.0)
    }

    /// What to say to a question that has been here before. The window does it again only when it just looks something up.
    pub fn again(&self, name: &str, request: &Request<Vec<u8>>) -> Option<Answer> {
        let number = Self::number(request)?;
        let mut last = self.last();
        if let Some((_, kept)) = last.iter().find(|(known, _)| known == number) {
            let unknown = || {
                let why = "it is not known whether this was done";
                answer(StatusCode::TOO_EARLY, "text/plain", why.into())
            };
            return kept.clone().or_else(|| (!only_looks(name)).then(unknown));
        }
        if last.len() == Self::LAST {
            last.pop_front();
        }
        last.push_back((number.clone(), None));
        None
    }

    pub fn keep(&self, request: &Request<Vec<u8>>, answer: &Answer) {
        if answer.body().len() > Self::SHORT {
            return;
        }
        let mut last = self.last();
        let own = last
            .iter_mut()
            .rev()
            .find(|(known, _)| Some(known) == Self::number(request));
        if let Some((_, kept)) = own {
            *kept = Some(answer.clone());
        }
    }
}

/// Whether the window can do this twice.
fn only_looks(name: &str) -> bool {
    let (name, _) = name.split_once('/').unwrap_or((name, ""));
    matches!(
        name,
        "read"
            | "list"
            | "way"
            | "windows"
            | "screens"
            | "power"
            | "idle"
            | "system"
            | "device"
            | "apps"
            // The page before is gone by then in any case
            | "linkopen"
    )
}

#[cfg(test)]
mod tests;
