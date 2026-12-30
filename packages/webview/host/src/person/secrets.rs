//! Passwords and the like, in the place that each system has for them: the keychain of a Mac, the credentials of Windows, and on Linux
//! whatever keeps the secrets of the desktop. What they are never goes into a message or an error, and never into a file of ours: where
//! there is no such place, nothing is kept.
#[cfg(target_os = "linux")]
#[path = "secrets/linux.rs"]
mod system;
#[cfg(target_os = "macos")]
#[expect(
    non_upper_case_globals,
    reason = "the constants of the system are written so"
)]
#[path = "secrets/macos.rs"]
mod system;
#[cfg(windows)]
#[path = "secrets/windows.rs"]
mod system;

use std::io::{Error, Result};
use std::result;

use serde::Deserialize;

use crate::names::{AppId, AppName, Prompt, SecretName};
use crate::person::sealed;

/// Windows takes no more (`CRED_MAX_CREDENTIAL_BLOB_SIZE`). It is the same everywhere, so that an app does not fail only there.
const MOST: usize = 2560;
/// What seals a secret, and what the person is asked, take some of that room.
const MOST_SEALED: usize = 2048;

/// Without `Debug`, so that nobody prints it.
#[derive(Deserialize)]
#[serde(try_from = "String")]
pub struct SecretText(String);

impl TryFrom<String> for SecretText {
    type Error = &'static str;

    fn try_from(text: String) -> result::Result<Self, &'static str> {
        // libsecret would keep only what is before it
        let fits = text.len() <= MOST && !text.contains('\0');
        fits.then_some(Self(text)).ok_or("it does not fit")
    }
}

#[derive(Deserialize)]
pub struct Named {
    pub name: SecretName,
}

#[derive(Deserialize)]
pub struct Secret {
    pub name: SecretName,
    /// Nothing takes it away.
    pub text: Option<SecretText>,
    /// The person is asked who they are before anybody gets it, with these words.
    #[serde(default)]
    pub verify: Option<Prompt>,
}

impl Secret {
    /// What serde says of a wrong one could have the secret in it.
    pub fn read(body: &[u8]) -> result::Result<Self, String> {
        let secret: Option<Self> = serde_json::from_slice(body).ok();
        let fits = |secret: &Self| {
            let length = secret.text.as_ref().map_or(0, |text| text.0.len());
            secret.verify.is_none() || length <= MOST_SEALED
        };
        secret.filter(fits).ok_or_else(|| {
            format!(
                "a secret has a name of 1 to 255 letters, and a text of at most {MOST} bytes. With `verify`, which has 1 to 100 letters, it is at most {MOST_SEALED}"
            )
        })
    }
}

/// Nothing when there is none of this name.
pub fn get(id: &AppId, name: &SecretName) -> Result<Option<String>> {
    let Some(kept) = system::get(id.as_str(), name.as_ref())? else {
        return Ok(None);
    };
    let kept = if sealed::is(&kept) {
        sealed::open(id, name, &kept)?
    } else {
        kept
    };
    // Another program could have put it there
    let text = String::from_utf8(kept);
    text.map(Some)
        .map_err(|_| Error::other("the secret is not a text"))
}

pub fn set(id: &AppId, app: &AppName, secret: &Secret) -> Result<()> {
    let name = secret.name.as_ref();
    let Some(SecretText(text)) = &secret.text else {
        return system::remove(id.as_str(), name);
    };
    let text = text.as_bytes();
    let sealed = secret
        .verify
        .as_ref()
        .map(|prompt| sealed::seal(id, &secret.name, prompt, text))
        .transpose()?;
    system::set(
        id.as_str(),
        app.as_ref(),
        name,
        sealed.as_deref().unwrap_or(text),
    )
}

#[cfg(test)]
mod tests;
