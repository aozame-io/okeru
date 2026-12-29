//! `appFetch()` of a page (`src/page/fetch.ts`): the window speaks to the server, and not the page, so no rule of a browser about other
//! sites is in the way. Only for the addresses that the maker of the app has written (`addresses.rs`).
//!
//! What speaks is what each system has for this: its certificates and its proxies count, and the window stays small. None of them keeps
//! cookies or answers, or follows to another address. The page follows, by asking anew, and so each address is looked at.
mod addresses;
#[cfg(target_os = "linux")]
#[path = "fetch/linux.rs"]
mod system;
#[cfg(target_os = "macos")]
#[path = "fetch/macos.rs"]
mod system;
#[cfg(windows)]
#[path = "fetch/windows.rs"]
mod system;

pub use addresses::Rule;
use addresses::WebAddress;

use crate::about::About;
use crate::asked::{Answer, answer, json};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
#[cfg(not(target_os = "macos"))]
use std::pin::pin;
use std::str::FromStr;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
#[cfg(not(target_os = "macos"))]
use std::task::Context;
use std::task::{Poll, Waker};
use wry::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode};

/// What takes the answer to the page.
type Reply = Box<dyn FnOnce(Answer) + Send>;

/// By which the page knows a request that has begun.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq, Serialize)]
pub struct FetchNumber(u32);
impl FromStr for FetchNumber {
    type Err = String;
    fn from_str(text: &str) -> Result<Self, String> {
        text.parse().map(Self).map_err(|_| "no number".into())
    }
}

/// What a page may ask for.
pub enum Asked {
    Begin(Box<Begin>),
    /// The beginning of the answer.
    Head(FetchNumber),
    /// What has come of the answer since the last time.
    More(FetchNumber),
    /// Another piece of what is sent.
    Send(FetchNumber),
    /// There are no more pieces.
    Sent(FetchNumber),
    Stop(FetchNumber),
}
impl Asked {
    /// As `crate::asked::Asked::read`.
    pub fn read(name: &str, number: &str, body: &[u8]) -> Result<Self, String> {
        Ok(match name {
            "fetch" => Self::Begin(Box::new(Begin::read(body)?)),
            "fetchhead" => Self::Head(number.parse()?),
            "fetchmore" => Self::More(number.parse()?),
            "fetchsend" => Self::Send(number.parse()?),
            "fetchsent" => Self::Sent(number.parse()?),
            "fetchstop" => Self::Stop(number.parse()?),
            _ => return Err("there is no such question".into()),
        })
    }
}

/// How the page says what it wants.
#[derive(Deserialize)]
pub struct Wanted {
    /// Another one each time that the page is loaded.
    load: Load,
    url: WebAddress,
    method: Way,
    headers: Headers,
    body: Sends,
}
#[derive(Clone, Default, Deserialize, PartialEq)]
#[serde(try_from = "String")]
struct Load(String);
impl TryFrom<String> for Load {
    type Error = &'static str;
    fn try_from(text: String) -> Result<Self, Self::Error> {
        (text.len() <= 100)
            .then_some(Self(text))
            .ok_or("it is too long")
    }
}
#[derive(Deserialize)]
#[serde(try_from = "String")]
struct Way(Method);
impl TryFrom<String> for Way {
    type Error = String;
    fn try_from(text: String) -> Result<Self, String> {
        let method = Method::from_str(&text).map_err(|error| error.to_string())?;
        // As fetch() has it: they are for what stands in between
        if method == Method::CONNECT || method == Method::TRACE || text.len() > 100 {
            return Err(format!("{text} cannot be sent"));
        }
        Ok(Self(method))
    }
}
#[derive(Deserialize)]
#[serde(try_from = "Vec<(String, String)>")]
struct Headers(HeaderMap);
/// They are between the two programs, and the system writes them. Another `host` would lead past what may be fetched.
const OWN: [&str; 12] = [
    "accept-encoding",
    "connection",
    "content-length",
    "expect",
    "host",
    "keep-alive",
    "proxy-authorization",
    "proxy-connection",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
];
impl TryFrom<Vec<(String, String)>> for Headers {
    type Error = String;
    fn try_from(all: Vec<(String, String)>) -> Result<Self, String> {
        let mut headers = HeaderMap::new();
        for (name, value) in all {
            let wrong = || format!("the header {name} cannot be sent: only ASCII can");
            let key = HeaderName::from_str(&name).map_err(|_| wrong())?;
            if OWN.contains(&key.as_str()) {
                continue;
            }
            let value = HeaderValue::from_str(&value).map_err(|_| wrong())?;
            value.to_str().map_err(|_| wrong())?;
            headers.append(key, value);
        }
        Ok(Self(headers))
    }
}
#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
enum Sends {
    Nothing,
    /// It comes with the question.
    Whole,
    /// It comes in pieces, and has as many bytes as this, if that is known.
    Pieces(Option<u64>),
}
/// The question of the page: what it wants in one line of JSON, and then what it sends.
pub struct Begin {
    pub wanted: Wanted,
    whole: Vec<u8>,
}
impl Begin {
    pub fn read(body: &[u8]) -> Result<Self, String> {
        let end = body.iter().position(|byte| *byte == b'\n');
        let (line, rest) = body.split_at(end.unwrap_or(body.len()));
        let wanted: Wanted = serde_json::from_slice(line).map_err(|error| error.to_string())?;
        let whole = rest.get(1..).unwrap_or_default().to_vec();
        Ok(Self { wanted, whole })
    }
}

/// What a system is to send.
struct Outgoing {
    url: WebAddress,
    method: Method,
    headers: HeaderMap,
    body: Body,
}
enum Body {
    Nothing,
    Whole(Vec<u8>),
    /// They come from the exchange, and are as many bytes as this, if that is known.
    Pieces(Option<u64>),
}

/// The beginning of the answer of a server.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Head {
    status: u16,
    status_text: String,
    headers: Vec<(String, String)>,
}
/// Each byte as a letter, as the web has it. Servers send any bytes in their headers, and not all of them are UTF-8.
fn letters(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| char::from(*byte)).collect()
}

/// What a system has made a text of. One that is no UTF-8 came as letters already.
#[cfg(not(target_os = "linux"))]
fn latin(text: &str) -> String {
    if text.chars().all(|letter| u32::from(letter) < 0x100) {
        text.to_owned()
    } else {
        letters(text.as_bytes())
    }
}

/// So much of an answer waits for the page. After that the server waits.
const ROOM: usize = 1024 * 1024;
const GONE: &str = "the request has ended";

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
struct Exchange(Mutex<State>);
impl Exchange {
    fn state(&self) -> MutexGuard<'_, State> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
    /// Answers whoever can be answered now. Not while the state is held: an answer may bring the next question at once.
    fn change(&self, change: impl FnOnce(&mut State)) {
        let mut state = self.state();
        change(&mut state);
        let mut answers: Vec<(Reply, Answer)> = vec![];
        if let Some(head) = &state.head {
            let head = json(head);
            answers.extend(state.asks_head.take().map(|reply| (reply, head)));
        }
        if !state.came.is_empty() {
            if let Some(reply) = state.asks_more.take() {
                answers.push((reply, bytes(std::mem::take(&mut state.came))));
            }
        } else if matches!(state.ended, Some(Ok(()))) {
            // Nothing in it is the end
            answers.extend(state.asks_more.take().map(|reply| (reply, bytes(vec![]))));
        }
        if let Some(ended) = &state.ended {
            let why = ended.as_ref().err().map_or(GONE, String::as_str).to_owned();
            let left = std::mem::take(&mut state.leaves);
            let waiting = left.into_iter().map(|(_, reply)| reply);
            let waiting = waiting.chain(state.asks_head.take());
            // It gets what has come before, and hears of it the next time
            let waiting = waiting.chain(state.asks_more.take());
            answers.extend(waiting.map(|reply| (reply, failed(&why))));
        }
        let wakers = std::mem::take(&mut state.wakers);
        drop(state);
        wakers.into_iter().for_each(Waker::wake);
        for (reply, answer) in answers {
            reply(answer);
        }
    }

    // For the page

    fn give_head(&self, reply: Reply) {
        self.change(|state| state.asks_head = Some(reply));
    }
    fn give_more(&self, reply: Reply) {
        self.change(|state| state.asks_more = Some(reply));
    }
    /// The page hears of it when the system has taken it, and only then sends more.
    fn send(&self, piece: Vec<u8>, reply: Reply) {
        self.change(|state| state.leaves.push_back((piece, reply)));
    }
    fn sent(&self) {
        self.change(|state| state.all_left = true);
    }
    fn stop(&self) {
        self.change(|state| {
            state.is_stopped = true;
            state.came.clear();
            state.ended.get_or_insert_with(|| Err(GONE.into()));
        });
    }

    // For the system

    fn has_head(&self, head: Head) {
        self.change(|state| state.head = Some(head));
    }
    fn has(&self, piece: &[u8]) {
        self.change(|state| {
            if state.ended.is_none() {
                state.came.extend_from_slice(piece);
            }
        });
    }
    fn end(&self, how: Result<(), String>) {
        self.change(|state| {
            state.ended.get_or_insert(how);
        });
    }
    /// Asks again whenever something has changed, until there is something.
    async fn until<T>(&self, mut look: impl FnMut(&mut State) -> Option<T>) -> T {
        std::future::poll_fn(|context| {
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
    #[cfg(not(target_os = "macos"))]
    async fn room(&self) {
        self.until(|state| (state.came.len() < ROOM).then_some(()))
            .await;
    }
    /// Another piece to send, and what to say once it is sent. Nothing after the last one.
    async fn piece(&self) -> Option<(Vec<u8>, Reply)> {
        self.until(|state| match state.leaves.pop_front() {
            None => (state.all_left || state.ended.is_some()).then_some(None),
            piece => Some(piece),
        })
        .await
    }
    /// Nothing that is sent now gets there any more.
    #[cfg(target_os = "macos")]
    fn is_over(&self) -> bool {
        self.state().ended.is_some()
    }
    /// For a system that is told what to do: whether the page has stopped it, whether it has ended, and whether there is room. It is
    /// woken by what changes, unless it was the last time.
    #[cfg(target_os = "macos")]
    fn watch(&self, waker: &Waker) -> (bool, bool, bool) {
        let mut state = self.state();
        let is_over = state.ended.is_some();
        if !is_over {
            state.wake_later(waker);
        }
        (state.is_stopped, is_over, state.came.len() < ROOM)
    }
    /// Does this until the page wants no more of it. What it holds is let go of then, and with that the connection.
    #[cfg(not(target_os = "macos"))]
    async fn unless_stopped(&self, task: impl Future<Output = Result<(), String>>) {
        let mut task = pin!(task);
        let mut stop = pin!(self.until(|state| state.is_stopped.then_some(())));
        let how = std::future::poll_fn(|context: &mut Context<'_>| {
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

fn bytes(body: Vec<u8>) -> Answer {
    answer(StatusCode::OK, "application/octet-stream", body)
}
/// The page makes a `TypeError` of it, as `fetch()` does when there is no answer.
fn failed(why: &str) -> Answer {
    answer(StatusCode::BAD_REQUEST, "text/plain", why.into())
}
fn taken(reply: Reply) {
    reply(answer(StatusCode::OK, "text/plain", vec![]));
}

/// What the page of one window has begun.
#[derive(Default)]
pub struct Fetches(Mutex<Open>);
#[derive(Default)]
struct Open {
    load: Load,
    next: u32,
    all: HashMap<FetchNumber, Arc<Exchange>>,
}
impl Fetches {
    fn open(&self) -> MutexGuard<'_, Open> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
    /// What is not there yet is answered once it is.
    pub fn answer(self: &Arc<Self>, asked: Asked, body: &[u8], about: &Arc<About>, reply: Reply) {
        match asked {
            Asked::Begin(begin) => {
                let (own, about) = (self.clone(), about.clone());
                // Where a name leads to can take seconds, and the few threads that stay are for files
                std::thread::spawn(move || reply(own.begin(*begin, &about.fetch)));
            }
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
    fn begin(&self, begin: Begin, rules: &[Rule]) -> Answer {
        let Begin { wanted, whole } = begin;
        let Wanted {
            load,
            url,
            method,
            headers,
            body,
        } = wanted;
        if !addresses::may(rules, &url, addresses::look_up) {
            let why = format!(
                "the app may not fetch from {}. Whoever makes it can add that to `fetch` in okeru.config.ts",
                url.origin()
            );
            return answer(StatusCode::FORBIDDEN, "text/plain", why.into());
        }
        let exchange = Arc::new(Exchange::default());
        let number = {
            let mut open = self.open();
            if open.load != load {
                // The page that began the others is gone
                open.all.drain().for_each(|(_, one)| one.stop());
                open.load = load;
            }
            let number = FetchNumber(open.next);
            open.next = open.next.wrapping_add(1);
            open.all.insert(number, exchange.clone());
            number
        };
        let body = match body {
            Sends::Nothing => Body::Nothing,
            Sends::Whole => Body::Whole(whole),
            Sends::Pieces(length) => Body::Pieces(length),
        };
        let outgoing = Outgoing {
            url,
            method: method.0,
            headers: headers.0,
            body,
        };
        system::begin(outgoing, exchange);
        json(&number)
    }
    fn with(&self, number: FetchNumber, reply: Reply, act: impl FnOnce(&Exchange, Reply)) {
        let exchange = self.open().all.get(&number).cloned();
        match exchange {
            Some(exchange) => act(&exchange, reply),
            None => reply(failed(GONE)),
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
        let all = std::mem::take(&mut self.open().all);
        for one in all.into_values() {
            one.stop();
        }
    }
}

#[cfg(test)]
mod tests;
