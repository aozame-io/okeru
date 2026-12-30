//! What the page and the server have to do with each other: pieces that go and come, and who waits for them.
use std::collections::VecDeque;
#[cfg(not(target_os = "macos"))]
use std::pin::pin;
use std::sync::{Mutex, MutexGuard};
#[cfg(not(target_os = "macos"))]
use std::task::Context;
use std::task::{Poll, Waker};
use std::{future, mem};

use serde::Serialize;

use super::{bytes, failed};
use crate::app::locked::locked;
use crate::host::answer::{Answer, json};

/// What takes the answer to the page.
pub(super) type Give = Box<dyn FnOnce(Answer) + Send>;

/// The page waits for an answer forever, so there is one even when nobody gives it any more: the request was stopped, or something here
/// went wrong.
pub(super) struct Reply(pub(super) Option<Give>);

impl Reply {
    pub(super) fn give(mut self, answer: Answer) {
        if let Some(give) = self.0.take() {
            give(answer);
        }
    }
}

impl Drop for Reply {
    fn drop(&mut self) {
        if let Some(give) = self.0.take() {
            give(failed(GONE));
        }
    }
}

/// The beginning of the answer of a server.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Head {
    pub(super) status: u16,
    pub(super) status_text: String,
    pub(super) headers: Vec<(String, String)>,
}

/// Each byte as a letter, as the web has it. Servers send any bytes in their headers, and not all of them are UTF-8.
pub(super) fn letters(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| char::from(*byte)).collect()
}

/// What a system has made a text of. One that is no UTF-8 came as letters already.
#[cfg(not(target_os = "linux"))]
pub(super) fn latin(text: &str) -> String {
    if text.chars().all(|letter| u32::from(letter) < 0x100) {
        text.to_owned()
    } else {
        letters(text.as_bytes())
    }
}

/// So much of an answer waits for the page. After that the server waits.
const ROOM: usize = 1024 * 1024;
/// So many requests run at once for one window. Windows and Macs need a thread for some of them.
pub(super) const MOST: usize = 1000;
pub(super) const GONE: &str = "the request has ended";

#[derive(Default)]
struct State {
    head: Option<Head>,
    asks_head: Option<Reply>,
    came: Vec<u8>,
    asks_more: Option<Reply>,
    ended: Option<Result<(), String>>,
    leaves: VecDeque<(Vec<u8>, Reply)>,
    all_left: bool,
    is_stopped: bool,
    /// What waits for something to change here.
    wakers: Vec<Waker>,
}

impl State {
    fn wake_later(&mut self, waker: &Waker) {
        if !self.wakers.iter().any(|other| other.will_wake(waker)) {
            self.wakers.push(waker.clone());
        }
    }
}

/// Between the page, which asks when it wants to, and the system, which has something when it has. Neither ever waits for the other
/// with a thread of its own.
#[derive(Default)]
pub(super) struct Exchange(Mutex<State>);

impl Exchange {
    fn state(&self) -> MutexGuard<'_, State> {
        locked(&self.0)
    }

    /// Answers whoever can be answered now. Not while the state is held: an answer may bring the next question at once.
    fn change<T>(&self, change: impl FnOnce(&mut State) -> T) -> T {
        let mut state = self.state();
        let changed = change(&mut state);
        let mut answers: Vec<(Reply, Answer)> = vec![];
        if let Some(head) = &state.head {
            let head = json(head);
            answers.extend(state.asks_head.take().map(|reply| (reply, head)));
        }
        if !state.came.is_empty() {
            if let Some(reply) = state.asks_more.take() {
                answers.push((reply, bytes(mem::take(&mut state.came))));
            }
        } else if matches!(state.ended, Some(Ok(()))) {
            // Nothing in it is the end
            answers.extend(state.asks_more.take().map(|reply| (reply, bytes(vec![]))));
        }
        if let Some(ended) = &state.ended {
            let why = ended.as_ref().err().map_or(GONE, String::as_str).to_owned();
            let left = mem::take(&mut state.leaves);
            let waiting = left.into_iter().map(|(_, reply)| reply);
            let waiting = waiting.chain(state.asks_head.take());
            // It gets what has come before, and hears of it the next time
            let waiting = waiting.chain(state.asks_more.take());
            answers.extend(waiting.map(|reply| (reply, failed(&why))));
        }
        let wakers = mem::take(&mut state.wakers);
        drop(state);
        wakers.into_iter().for_each(Waker::wake);
        for (reply, answer) in answers {
            reply.give(answer);
        }
        changed
    }

    // For the page

    pub(super) fn give_head(&self, reply: Reply) {
        // One that has waited before is told that nothing comes, once the state is free
        drop(self.change(|state| state.asks_head.replace(reply)));
    }

    pub(super) fn give_more(&self, reply: Reply) {
        drop(self.change(|state| state.asks_more.replace(reply)));
    }

    /// The page hears of it when the system has taken it, and only then sends more.
    pub(super) fn send(&self, piece: Vec<u8>, reply: Reply) {
        self.change(|state| state.leaves.push_back((piece, reply)));
    }

    pub(super) fn sent(&self) {
        self.change(|state| state.all_left = true);
    }

    pub(super) fn stop(&self) {
        self.change(|state| {
            state.is_stopped = true;
            state.came.clear();
            state.ended.get_or_insert_with(|| Err(GONE.into()));
        });
    }

    // For the system

    pub(super) fn has_head(&self, head: Head) {
        self.change(|state| state.head = Some(head));
    }

    pub(super) fn has(&self, piece: &[u8]) {
        self.change(|state| {
            if state.ended.is_none() {
                state.came.extend_from_slice(piece);
            }
        });
    }

    pub(super) fn end(&self, how: Result<(), String>) {
        self.change(|state| {
            state.ended.get_or_insert(how);
        });
    }

    /// Asks again whenever something has changed, until there is something.
    async fn until<T>(&self, mut look: impl FnMut(&mut State) -> Option<T>) -> T {
        future::poll_fn(|context| {
            let mut state = self.state();
            if let Some(found) = look(&mut state) {
                return Poll::Ready(found);
            }
            state.wake_later(context.waker());
            Poll::Pending
        })
        .await
    }

    /// The page has taken enough of what has come.
    pub(super) async fn room(&self) {
        self.until(|state| (state.came.len() < ROOM).then_some(()))
            .await;
    }

    /// Another piece to send, and what to say once it is sent. Nothing after the last one.
    pub(super) async fn piece(&self) -> Option<(Vec<u8>, Reply)> {
        self.until(|state| match state.leaves.pop_front() {
            None => (state.all_left || state.ended.is_some()).then_some(None),
            piece => Some(piece),
        })
        .await
    }

    /// Nothing that is sent now gets there any more.
    pub(super) fn is_over(&self) -> bool {
        self.state().ended.is_some()
    }

    /// For a system that is told what to do: whether the page has stopped it, whether it has ended, and whether there is room. It is
    /// woken by what changes, unless it was the last time.
    #[cfg(target_os = "macos")]
    pub(super) fn watch(&self, waker: &Waker) -> (bool, bool, bool) {
        let mut state = self.state();
        let is_over = state.ended.is_some();
        if !is_over {
            state.wake_later(waker);
        }
        (state.is_stopped, is_over, state.came.len() < ROOM)
    }

    /// Does this until the page wants no more of it. What it holds is let go of then, and with that the connection.
    #[cfg(not(target_os = "macos"))]
    pub(super) async fn unless_stopped(&self, task: impl Future<Output = Result<(), String>>) {
        let mut task = pin!(task);
        let mut stop = pin!(self.until(|state| state.is_stopped.then_some(())));
        let how = future::poll_fn(|context: &mut Context<'_>| {
            if stop.as_mut().poll(context).is_ready() {
                return Poll::Ready(None);
            }
            task.as_mut().poll(context).map(Some)
        });
        if let Some(how) = how.await {
            self.end(how);
        }
    }
}
