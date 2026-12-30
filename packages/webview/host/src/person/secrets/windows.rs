use std::{ptr, slice};

use windows::Win32::Foundation::ERROR_NOT_FOUND;
use windows::Win32::Security::Credentials::{
    CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredDeleteW, CredFree, CredReadW,
    CredWriteW,
};
use windows::core;
use windows::core::{HSTRING, PWSTR};

use super::{Error, Result};

/// An id has no `/`, so no other app has the same.
fn target(id: &str, name: &str) -> HSTRING {
    format!("{id}/{name}").into()
}

/// Nothing when there is no such entry.
fn found(said: core::Result<()>) -> Result<Option<()>> {
    match said {
        Ok(()) => Ok(Some(())),
        Err(error) if error.code() == ERROR_NOT_FOUND.to_hresult() => Ok(None),
        Err(error) => Err(Error::other(error.message())),
    }
}

pub fn get(id: &str, name: &str) -> Result<Option<Vec<u8>>> {
    let mut entry = ptr::null_mut();
    // SAFETY: Windows writes there where the entry is
    let said = unsafe { CredReadW(&target(id, name), CRED_TYPE_GENERIC, None, &raw mut entry) };
    if found(said)?.is_none() {
        return Ok(None);
    }
    // SAFETY: the entry is there until it is freed. An empty one has no place
    unsafe {
        let CREDENTIALW {
            CredentialBlob: from,
            CredentialBlobSize: size,
            ..
        } = *entry;
        let text = if from.is_null() {
            vec![]
        } else {
            slice::from_raw_parts(from, size as usize).to_vec()
        };
        CredFree(entry.cast());
        Ok(Some(text))
    }
}

pub fn set(id: &str, app: &str, name: &str, text: &[u8]) -> Result<()> {
    let (target, app) = (target(id, name), HSTRING::from(app));
    let mut text = text.to_vec();
    let entry = CREDENTIALW {
        Type: CRED_TYPE_GENERIC,
        TargetName: PWSTR(target.as_ptr().cast_mut()),
        CredentialBlobSize: u32::try_from(text.len()).map_err(Error::other)?,
        CredentialBlob: text.as_mut_ptr(),
        // It does not go to other computers of the person
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        UserName: PWSTR(app.as_ptr().cast_mut()),
        ..Default::default()
    };
    // SAFETY: all that the entry points to lives until the call is over, and is only read
    let said = unsafe { CredWriteW(&raw const entry, 0) };
    said.map_err(|error| Error::other(error.message()))
}

pub fn remove(id: &str, name: &str) -> Result<()> {
    // SAFETY: it only reads the name
    found(unsafe { CredDeleteW(&target(id, name), CRED_TYPE_GENERIC, None) }).map(drop)
}
