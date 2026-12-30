//! The side of one window: what waits for its page, and who waits there.
use std::collections::{BTreeMap, VecDeque};
use std::io::Error;

use serde::Serialize;
use wry::http::StatusCode;

use super::parts::framed;
use super::{LinkNumber, MOST, WAITING};
use crate::host::answer::{Answer, answer};

/// What takes the answer to the page.
pub type Give = Box<dyn FnOnce(Answer) + Send>;

/// The page is told that all it has sent up to this turn is lost.
#[derive(Serialize)]
#[serde(tag = "kind", rename = "ended")]
struct Ended {
    until: u32,
    why: String,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename = "gone")]
pub(super) struct Gone {}

#[derive(Default)]
pub(super) struct Link {
    /// The next frame that is to go to the helper.
    pub(super) next: u32,
    /// Those that came before their turn. Nothing stands for one that was refused.
    pub(super) early: BTreeMap<u32, Option<Vec<u8>>>,
    /// What the page has not asked for yet.
    pub(super) waits: VecDeque<Vec<u8>>,
    /// How many frames there were for the page. Several questions are open at once, so the page has to put the answers in order.
    count: u32,
    /// The page has asked, and nothing was there. Those that came with a call are used up first, so that one stays for what comes later.
    pub(super) called: VecDeque<Give>,
    pub(super) asked: VecDeque<Give>,
    /// The bytes in `early` and `waits`.
    pub(super) held: usize,
    /// The helper that has heard of this page, and the last turn that it got.
    pub(super) told: Option<(u64, u32)>,
    pub(super) is_closed: bool,
}

impl Link {
    fn hand(&mut self) {
        while !self.waits.is_empty()
            && let Some(give) = self.called.pop_front().or_else(|| self.asked.pop_front())
        {
            let mut all = self.waits.pop_front().unwrap_or_default();
            while let Some(next) = self.waits.front()
                && all.len() + next.len() <= MOST
            {
                all.extend(next);
                self.waits.pop_front();
            }
            self.held -= all.len();
            give(bytes(all));
        }
    }

    pub(super) fn wait(&mut self, give: Give, is_call: bool) {
        let all = if is_call {
            &mut self.called
        } else {
            &mut self.asked
        };
        all.push_back(give);
        if all.len() > WAITING
            && let Some(give) = all.pop_front()
        {
            give(bytes(vec![]));
        }
        self.hand();
    }

    /// What the page has sent up to this turn gets no answer.
    pub(super) fn end(&mut self, number: LinkNumber, until: u32, why: &Error) {
        let why = why.to_string();
        if let Ok(frame) = framed(number, &Ended { until, why }, &[]) {
            self.push(frame);
        }
    }

    pub(super) fn push(&mut self, mut frame: Vec<u8>) {
        if !self.is_closed {
            // The page knows which one it is
            if let Some(first) = frame.first_chunk_mut() {
                *first = self.count.to_le_bytes();
            }
            self.count = self.count.wrapping_add(1);
            self.held += frame.len();
            self.waits.push_back(frame);
            self.hand();
        }
    }
}

pub(super) fn bytes(body: Vec<u8>) -> Answer {
    answer(StatusCode::OK, "application/octet-stream", body)
}

/// The page begins anew when it hears this.
pub fn closed() -> Answer {
    answer(
        StatusCode::GONE,
        "text/plain",
        b"this page was closed".into(),
    )
}
