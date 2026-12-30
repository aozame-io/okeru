//! What the page wants to have sent. All of it is looked at before anything goes out.
use std::str::FromStr;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use wry::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode};

use super::exchange::{Exchange, GONE};
use super::{failed, system};
use crate::host::answer::{Answer, answer};
use crate::host::connect;
use crate::host::connect::{Rule, WebAddress};

/// By which the page knows a request that has begun.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq, Serialize)]
pub struct FetchNumber(pub(super) u32);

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
    /// As `crate::host::asked::Asked::read`.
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
    pub(super) load: Load,
    url: WebAddress,
    method: Way,
    headers: Headers,
    body: Sends,
}

#[derive(Clone, Default, Deserialize, PartialEq)]
#[serde(try_from = "String")]
pub(super) struct Load(pub(super) String);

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
        let is_between = ["CONNECT", "TRACE", "TRACK"]
            .iter()
            .any(|one| text.eq_ignore_ascii_case(one));
        if is_between || text.len() > 100 {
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
            headers
                .try_append(key, value)
                .map_err(|_| "there are too many headers")?;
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
    pub(super) whole: Vec<u8>,
}

impl Begin {
    pub fn read(body: &[u8]) -> Result<Self, String> {
        let end = body.iter().position(|byte| *byte == b'\n');
        let (line, rest) = body.split_at(end.unwrap_or(body.len()));
        let wanted: Wanted = serde_json::from_slice(line).map_err(|error| error.to_string())?;
        let whole = rest.get(1..).unwrap_or_default().to_vec();
        Ok(Self { wanted, whole })
    }

    /// May take a while.
    pub(super) fn go(self, rules: &[Rule], exchange: Arc<Exchange>) -> Result<(), Answer> {
        let Wanted {
            url,
            method,
            headers,
            body,
            ..
        } = self.wanted;
        if !connect::may(rules, &url, connect::look_up) {
            let why = format!(
                "the app may not connect to {}. Whoever makes it can add that to `connect` in okeru.config.ts",
                url.origin()
            );
            return Err(answer(StatusCode::FORBIDDEN, "text/plain", why.into()));
        }
        // The page may have gone meanwhile
        if exchange.is_over() {
            return Err(failed(GONE));
        }
        let body = match body {
            Sends::Nothing => Body::Nothing,
            Sends::Whole => Body::Whole(self.whole),
            Sends::Pieces(length) => Body::Pieces(length),
        };
        let outgoing = Outgoing {
            url,
            method: method.0,
            headers: headers.0,
            body,
        };
        system::begin(outgoing, exchange);
        Ok(())
    }
}

/// What a system is to send.
pub(super) struct Outgoing {
    pub(super) url: WebAddress,
    pub(super) method: Method,
    pub(super) headers: HeaderMap,
    pub(super) body: Body,
}

pub(super) enum Body {
    Nothing,
    Whole(Vec<u8>),
    /// They come from the exchange, and are as many bytes as this, if that is known.
    Pieces(Option<u64>),
}
