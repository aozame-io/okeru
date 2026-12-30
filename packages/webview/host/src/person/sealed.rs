//! Secrets that nobody gets before the person at the computer has shown who they are, as in `identity.rs`. That is no question which this
//! program asks and could leave out: what is kept is locked, and the system opens it only for the person. A Mac has the key in its Secure
//! Enclave, and Windows makes it anew from what Windows Hello signs.
#[cfg(target_os = "linux")]
#[path = "sealed/linux.rs"]
mod system;
#[cfg(target_os = "macos")]
#[path = "sealed/macos.rs"]
mod system;
#[cfg(windows)]
#[path = "sealed/windows.rs"]
mod system;
use std::io::{Error, ErrorKind, Result};
use std::sync::{Mutex, PoisonError};

use crate::names::{AppId, Prompt, SecretName};

/// No text in UTF-8 begins so. The number after it is for another form in the future.
const MARK: [u8; 2] = [0xff, 1];
/// The person is asked one thing at a time.
static ASKING: Mutex<()> = Mutex::new(());

/// Each part has its length before it, and the last one has none.
fn joined(parts: &[&[u8]], last: &[u8]) -> Result<Vec<u8>> {
    let mut all = MARK.to_vec();
    for part in parts {
        let length = u16::try_from(part.len()).map_err(Error::other)?;
        all.extend(length.to_be_bytes());
        all.extend(*part);
    }
    all.extend(last);
    Ok(all)
}
/// One part, and what is after it.
fn part(from: &[u8]) -> Result<(&[u8], &[u8])> {
    from.split_first_chunk::<2>()
        .and_then(|(length, rest)| rest.split_at_checked(u16::from_be_bytes(*length).into()))
        .ok_or_else(broken)
}
fn broken() -> Error {
    Error::other("the secret is broken")
}

pub fn is(kept: &[u8]) -> bool {
    kept.first() == MARK.first()
}
/// What may be kept anywhere.
pub fn seal(id: &AppId, name: &SecretName, prompt: &Prompt, text: &[u8]) -> Result<Vec<u8>> {
    if !crate::person::identity::can() {
        let why = "this computer cannot ask the person who they are";
        return Err(Error::new(ErrorKind::Unsupported, why));
    }
    let _one = ASKING.lock().unwrap_or_else(PoisonError::into_inner);
    let prompt = prompt.as_ref();
    let (key, locked) = system::lock(&whose(id, name, prompt), text)?;
    joined(&[prompt.as_bytes(), &key], &locked)
}
/// Asks the person.
pub fn open(id: &AppId, name: &SecretName, kept: &[u8]) -> Result<Vec<u8>> {
    let kept = kept.strip_prefix(&MARK).ok_or_else(broken)?;
    let (prompt, kept) = part(kept)?;
    let (key, locked) = part(kept)?;
    let prompt = std::str::from_utf8(prompt).map_err(|_| broken())?;
    let _one = ASKING.lock().unwrap_or_else(PoisonError::into_inner);
    system::unlock(&whose(id, name, prompt), key, locked)
}

/// Which secret it is.
#[cfg_attr(
    not(windows),
    expect(
        dead_code,
        reason = "a Mac wants only the words, and Linux seals nothing"
    )
)]
struct Whose<'a> {
    id: &'a str,
    name: &'a str,
    prompt: &'a str,
}
fn whose<'a>(id: &'a AppId, name: &'a SecretName, prompt: &'a str) -> Whose<'a> {
    Whose {
        id: id.as_str(),
        name: name.as_ref(),
        prompt,
    }
}




#[cfg(test)]
mod tests;
