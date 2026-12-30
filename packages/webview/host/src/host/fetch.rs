//! `appFetch()` of a page (`src/page/fetch.ts`): the window speaks to the server, and not the page, so no rule of a browser about other
//! sites is in the way. Only for the addresses that the maker of the app has written (`connect.rs`).
//!
//! What speaks is what each system has for this: its certificates and its proxies count, and the window stays small. None of them keeps
//! cookies or answers, or follows to another address. The page follows, by asking anew, and so each address is looked at.
mod asked;
mod exchange;
#[cfg(target_os = "linux")]
#[path = "fetch/linux.rs"]
mod system;
#[cfg(target_os = "macos")]
#[path = "fetch/macos.rs"]
mod system;
#[cfg(windows)]
#[path = "fetch/windows.rs"]
mod system;

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard};
use std::{mem, thread};

use asked::Load;
pub use asked::{Asked, FetchNumber};
use exchange::{Exchange, GONE, Give, Head, MOST, Reply};
use wry::http::StatusCode;

use crate::app::about::About;
use crate::app::locked::locked;
use crate::host::answer::{Answer, answer, json};
#[cfg(windows)]
use crate::host::connect::WebAddress;

fn bytes(body: Vec<u8>) -> Answer {
    answer(StatusCode::OK, "application/octet-stream", body)
}

/// The page makes a `TypeError` of it, as `fetch()` does when there is no answer.
fn failed(why: &str) -> Answer {
    answer(StatusCode::BAD_REQUEST, "text/plain", why.into())
}

fn taken(reply: Reply) {
    reply.give(answer(StatusCode::OK, "text/plain", vec![]));
}

/// What the page of one window has begun.
#[derive(Default)]
pub struct Fetches(Mutex<Open>);

#[derive(Default)]
struct Open {
    load: Load,
    next: u32,
    all: HashMap<FetchNumber, Arc<Exchange>>,
    /// The window has closed.
    is_closed: bool,
}

impl Fetches {
    fn open(&self) -> MutexGuard<'_, Open> {
        locked(&self.0)
    }

    /// What is not there yet is answered once it is.
    pub fn answer(self: &Arc<Self>, asked: Asked, body: &[u8], about: &Arc<About>, reply: Give) {
        let reply = Reply(Some(reply));
        match asked {
            Asked::Begin(begin) => match self.enter(&begin.wanted.load) {
                Ok((number, exchange)) => {
                    let (own, about) = (Arc::clone(self), Arc::clone(about));
                    // Where a name leads to can take seconds, and the few threads that stay are for files
                    thread::spawn(move || {
                        reply.give(match begin.go(&about.connect, exchange) {
                            Ok(()) => json(&number),
                            Err(refused) => {
                                own.stop(number);
                                refused
                            }
                        });
                    });
                }
                Err(why) => reply.give(failed(why)),
            },
            Asked::Head(number) => self.with(number, reply, Exchange::give_head),
            Asked::More(number) => self.with(number, reply, Exchange::give_more),
            Asked::Send(number) => self.with(number, reply, |exchange, reply| {
                exchange.send(body.to_vec(), reply);
            }),
            Asked::Sent(number) => self.with(number, reply, |exchange, reply| {
                exchange.sent();
                taken(reply);
            }),
            Asked::Stop(number) => {
                self.stop(number);
                taken(reply);
            }
        }
    }

    /// Before anything that takes time, so that what an older page has asked never comes after what the page of now asks.
    fn enter(&self, load: &Load) -> Result<(FetchNumber, Arc<Exchange>), &'static str> {
        let mut open = self.open();
        if open.is_closed {
            return Err(GONE);
        }
        let before = if open.load == *load {
            HashMap::new()
        } else {
            open.load = load.clone();
            mem::take(&mut open.all)
        };
        let running = open.all.values().filter(|one| !one.is_over()).count();
        let entered = if running < MOST {
            let number = FetchNumber(open.next);
            open.next = open.next.wrapping_add(1);
            let exchange = Arc::new(Exchange::default());
            open.all.insert(number, Arc::clone(&exchange));
            Ok((number, exchange))
        } else {
            Err("too many requests are open")
        };
        drop(open);
        // The page that began these is gone
        for one in before.into_values() {
            one.stop();
        }
        entered
    }

    fn with(&self, number: FetchNumber, reply: Reply, act: impl FnOnce(&Exchange, Reply)) {
        let exchange = self.open().all.get(&number).cloned();
        match exchange {
            Some(exchange) => act(&exchange, reply),
            None => reply.give(failed(GONE)),
        }
    }

    /// The page has all of it, or wants no more.
    fn stop(&self, number: FetchNumber) {
        let exchange = self.open().all.remove(&number);
        if let Some(exchange) = exchange {
            exchange.stop();
        }
    }

    /// The window has closed.
    pub fn stop_all(&self) {
        let mut open = self.open();
        open.is_closed = true;
        let all = mem::take(&mut open.all);
        drop(open);
        for one in all.into_values() {
            one.stop();
        }
    }
}

#[cfg(test)]
mod tests;
