use std::io::ErrorKind;
use std::ptr::{NonNull, null_mut};

use objc2_core_foundation::{
    CFBoolean, CFData, CFDictionary, CFRetained, CFString, CFType, kCFBooleanTrue,
};
use objc2_security::{
    SecItemAdd, SecItemCopyMatching, SecItemDelete, SecItemUpdate, errSecAuthFailed,
    errSecInteractionNotAllowed, errSecItemNotFound, errSecSuccess, errSecUserCanceled,
    kSecAttrAccount, kSecAttrLabel, kSecAttrService, kSecClass, kSecClassGenericPassword,
    kSecReturnData, kSecValueData,
};

use super::{Error, Result};

/// What an empty text is kept as, which no text is (it is not UTF-8). The keychain does not put nothing in the place of something: it
/// says that all went well, and keeps what was there.
const EMPTY: &[u8] = &[0xff];

type Entry<'a> = (&'a CFString, &'a CFType);
fn table(entries: &[Entry<'_>]) -> CFRetained<CFDictionary<CFString, CFType>> {
    let (keys, values): (Vec<_>, Vec<_>) = entries.iter().copied().unzip();
    CFDictionary::from_slices(&keys, &values)
}
/// The entry of this app with this name, and what else is said of it.
fn with<T>(
    id: &str,
    name: &str,
    more: &[Entry<'_>],
    run: impl FnOnce(&CFDictionary) -> T,
) -> T {
    let (id, name) = (CFString::from_str(id), CFString::from_str(name));
    // SAFETY: these are constants of the system
    let own: [Entry<'_>; 3] = unsafe {
        [
            (kSecClass, kSecClassGenericPassword),
            (kSecAttrService, &id),
            (kSecAttrAccount, &name),
        ]
    };
    run(table(&[&own, more].concat()).as_opaque())
}
fn done(status: i32) -> Result<()> {
    let kind = match status {
        errSecSuccess => return Ok(()),
        errSecItemNotFound => ErrorKind::NotFound,
        // The person said no, or cannot be asked
        errSecUserCanceled | errSecAuthFailed | errSecInteractionNotAllowed => {
            ErrorKind::PermissionDenied
        }
        _ => ErrorKind::Other,
    };
    Err(Error::new(kind, format!("the keychain says {status}")))
}

pub fn get(id: &str, name: &str) -> Result<Option<Vec<u8>>> {
    let mut found: *const CFType = null_mut();
    // SAFETY: the constant is always there
    let yes: &CFBoolean = unsafe { kCFBooleanTrue }.ok_or_else(|| Error::other("no true"))?;
    // SAFETY: `found` lives until the call is over
    let status = with(
        id,
        name,
        &[(unsafe { kSecReturnData }, yes)],
        |what| unsafe { SecItemCopyMatching(what, &raw mut found) },
    );
    if status == errSecItemNotFound {
        return Ok(None);
    }
    done(status)?;
    let found = NonNull::new(found.cast_mut()).ok_or_else(|| Error::other("nothing came"))?;
    // SAFETY: what a function with `Copy` in its name gives is ours
    let found = unsafe { CFRetained::from_raw(found) };
    let data = found.downcast::<CFData>();
    let data = data.map_err(|_| Error::other("the keychain gave something else"))?;
    let data = data.to_vec();
    Ok(Some(if data == EMPTY { vec![] } else { data }))
}
pub fn set(id: &str, app: &str, name: &str, text: &[u8]) -> Result<()> {
    let text = CFData::from_bytes(if text.is_empty() { EMPTY } else { text });
    // What the person sees in the list of the keychain
    let label = CFString::from_str(&format!("{app}: {name}"));
    // SAFETY: these are constants of the system
    let new: [Entry<'_>; 2] = unsafe { [(kSecValueData, &text), (kSecAttrLabel, &label)] };
    // SAFETY: both tables have what the keychain wants in them
    let status = with(id, name, &[], |what| unsafe {
        SecItemUpdate(what, table(&new).as_opaque())
    });
    if status != errSecItemNotFound {
        return done(status);
    }
    // SAFETY: nothing is to be given back
    done(with(id, name, &new, |what| unsafe {
        SecItemAdd(what, null_mut())
    }))
}
pub fn remove(id: &str, name: &str) -> Result<()> {
    // SAFETY: the table has what the keychain wants in it
    match with(id, name, &[], |what| unsafe { SecItemDelete(what) }) {
        errSecItemNotFound => Ok(()),
        status => done(status),
    }
}
