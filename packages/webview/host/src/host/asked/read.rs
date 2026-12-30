//! How a question is read from what the page sends.
use serde::de::DeserializeOwned;

use super::Asked;
use crate::host::page::plain;
use crate::names::Sent;

/// What a question says in its address.
pub(super) fn in_address<T: DeserializeOwned>(text: &str) -> Result<T, String> {
    said(
        plain(text)
            .ok_or("it is not written as an address")?
            .as_bytes(),
    )
}

pub fn said<T: DeserializeOwned>(body: &[u8]) -> Result<T, String> {
    serde_json::from_slice(body).map_err(|error| error.to_string())
}

/// A line of JSON, and then what goes to another window. That is large, and stays as it is: as a text in the JSON, each of the two pages
/// and the window would have to write all of it anew.
fn with_sent<T: DeserializeOwned>(body: &[u8]) -> Result<(T, Option<Sent>), String> {
    let end = body.iter().position(|byte| *byte == b'\n');
    let (line, rest) = body.split_at(end.unwrap_or(body.len()));
    let sent = rest.get(1..).map(|sent| Sent::try_from(text(sent)?));
    Ok((said(line)?, sent.transpose()?))
}

pub(super) fn text(body: &[u8]) -> Result<String, String> {
    String::from_utf8(body.to_vec()).map_err(|error| error.to_string())
}

impl Asked {
    pub(super) fn open(body: &[u8]) -> Result<Self, String> {
        let (opening, data) = with_sent(body)?;
        Ok(Self::Open(opening, data))
    }

    pub(super) fn send(body: &[u8]) -> Result<Self, String> {
        let (sending, data) = with_sent(body)?;
        Ok(Self::Send(sending, data.ok_or("nothing is sent")?))
    }

    pub(super) fn took(number: &str, body: &[u8]) -> Result<Self, String> {
        let number = number.parse();
        let number = number.map_err(|_| "there is no number".to_owned())?;
        Ok(Self::Took(number, said(body)?))
    }
}
