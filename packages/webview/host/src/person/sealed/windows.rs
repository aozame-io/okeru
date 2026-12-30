//! Windows Hello has one key for the app, which only signs. It signs the same bytes in the same way each time (RSA, PKCS #1 v1.5), so what
//! it signed is as good as a key. So the person is asked when a secret is put away, too. Windows takes no words for what it asks.
use windows::Security::Credentials::{
    KeyCredential, KeyCredentialCreationOption, KeyCredentialManager, KeyCredentialStatus,
};
use windows::Security::Cryptography::Core::{
    CryptographicEngine, CryptographicKey, HashAlgorithmNames, HashAlgorithmProvider,
    SymmetricAlgorithmNames, SymmetricKeyAlgorithmProvider,
};
use windows::Security::Cryptography::CryptographicBuffer;
use windows::Storage::Streams::IBuffer;
use windows::core;
use windows::core::{Array, HSTRING, Result as Said};

use super::{Error, ErrorKind, Result, Whose, broken};

/// What is signed, and what makes each locking another one (AES-GCM).
const SIGNED: u32 = 32;
const NONCE: u32 = 12;
const TAG: usize = 16;

fn bytes(buffer: &IBuffer) -> Said<Vec<u8>> {
    let mut bytes = Array::new();
    CryptographicBuffer::CopyToByteArray(buffer, &mut bytes)?;
    Ok(bytes.to_vec())
}

fn buffer(bytes: &[u8]) -> Said<IBuffer> {
    CryptographicBuffer::CreateFromByteArray(bytes)
}

fn wrong(error: &core::Error) -> Error {
    Error::other(error.message())
}

fn went(status: KeyCredentialStatus) -> Result<()> {
    let kind = match status {
        KeyCredentialStatus::Success => return Ok(()),
        KeyCredentialStatus::UserCanceled | KeyCredentialStatus::UserPrefersPassword => {
            ErrorKind::PermissionDenied
        }
        // Such as after the person has set up Windows Hello anew
        KeyCredentialStatus::NotFound => ErrorKind::NotFound,
        _ => ErrorKind::Other,
    };
    Err(Error::new(kind, format!("Windows Hello says {}", status.0)))
}

fn there(id: &str) -> Result<KeyCredential> {
    let opened = KeyCredentialManager::OpenAsync(&HSTRING::from(id))
        .and_then(|later| later.join())
        .map_err(|error| wrong(&error))?;
    went(opened.Status().map_err(|error| wrong(&error))?)?;
    opened.Credential().map_err(|error| wrong(&error))
}

fn there_or_new(id: &str) -> Result<KeyCredential> {
    match there(id) {
        Err(error) if error.kind() == ErrorKind::NotFound => {}
        said => return said,
    }
    let option = KeyCredentialCreationOption::FailIfExists;
    let made = KeyCredentialManager::RequestCreateAsync(&HSTRING::from(id), option)
        .and_then(|later| later.join())
        .map_err(|error| wrong(&error))?;
    went(made.Status().map_err(|error| wrong(&error))?)?;
    made.Credential().map_err(|error| wrong(&error))
}

/// Asks the person.
fn signed(credential: &KeyCredential, what: &IBuffer) -> Result<IBuffer> {
    let signed = credential
        .RequestSignAsync(what)
        .and_then(|later| later.join())
        .map_err(|error| wrong(&error))?;
    went(signed.Status().map_err(|error| wrong(&error))?)?;
    signed.Result().map_err(|error| wrong(&error))
}

fn key(signature: &IBuffer) -> Said<CryptographicKey> {
    let hash = HashAlgorithmProvider::OpenAlgorithm(&HashAlgorithmNames::Sha256()?)?;
    let hash = hash.HashData(signature)?;
    SymmetricKeyAlgorithmProvider::OpenAlgorithm(&SymmetricAlgorithmNames::AesGcm()?)?
        .CreateSymmetricKey(&hash)
}

/// It is read only as what it was put away as.
fn beside(whose: &Whose<'_>) -> Said<IBuffer> {
    buffer(format!("{}\0{}\0{}", whose.id, whose.name, whose.prompt).as_bytes())
}

pub(super) fn lock_with(signature: &IBuffer, whose: &Whose<'_>, text: &[u8]) -> Said<Vec<u8>> {
    let nonce = CryptographicBuffer::GenerateRandom(NONCE)?;
    let made = CryptographicEngine::EncryptAndAuthenticate(
        &key(signature)?,
        &buffer(text)?,
        &nonce,
        &beside(whose)?,
    )?;
    let parts = [nonce, made.AuthenticationTag()?, made.EncryptedData()?];
    let parts: Said<Vec<_>> = parts.iter().map(bytes).collect();
    Ok(parts?.concat())
}

pub(super) fn unlock_with(
    signature: &IBuffer,
    whose: &Whose<'_>,
    locked: &[u8],
) -> Result<Vec<u8>> {
    let (nonce, rest) = locked.split_at_checked(NONCE as usize).ok_or_else(broken)?;
    let (tag, locked) = rest.split_at_checked(TAG).ok_or_else(broken)?;
    let open = || {
        let text = CryptographicEngine::DecryptAndAuthenticate(
            &key(signature)?,
            &buffer(locked)?,
            &buffer(nonce)?,
            &buffer(tag)?,
            &beside(whose)?,
        )?;
        bytes(&text)
    };
    open().map_err(|error| wrong(&error))
}

pub fn lock(whose: &Whose<'_>, text: &[u8]) -> Result<(Vec<u8>, Vec<u8>)> {
    let credential = there_or_new(whose.id)?;
    let what = CryptographicBuffer::GenerateRandom(SIGNED).map_err(|error| wrong(&error))?;
    let signature = signed(&credential, &what)?;
    let locked = lock_with(&signature, whose, text).map_err(|error| wrong(&error))?;
    Ok((bytes(&what).map_err(|error| wrong(&error))?, locked))
}

pub fn unlock(whose: &Whose<'_>, key: &[u8], locked: &[u8]) -> Result<Vec<u8>> {
    let what = buffer(key).map_err(|error| wrong(&error))?;
    let signature = signed(&there(whose.id)?, &what)?;
    unlock_with(&signature, whose, locked)
}
