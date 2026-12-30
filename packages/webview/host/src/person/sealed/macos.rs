//! A key for each secret, made in the Secure Enclave, which never gives it away. Anybody can lock with it, and only the person can open.
//! The keychain would keep such a key only for an app with a profile of Apple. So the key lies beside the secret, in the form in which the
//! enclave gives it out (`toid`), which only the enclave of this Mac can read. `CryptoKit` gives the same as `dataRepresentation`.
use std::ptr::{NonNull, null_mut};

use objc2::rc::Retained;
use objc2_core_foundation::{
    CFBoolean, CFData, CFDictionary, CFError, CFNumber, CFRetained, CFString, CFType,
};
use objc2_foundation::NSString;
use objc2_local_authentication::LAContext;
use objc2_security::{
    SecAccessControl, SecAccessControlCreateFlags, SecKey, errSecUnimplemented,
    kSecAttrAccessControl, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, kSecAttrIsPermanent,
    kSecAttrKeyClass, kSecAttrKeyClassPrivate, kSecAttrKeySizeInBits, kSecAttrKeyType,
    kSecAttrKeyTypeECSECPrimeRandom, kSecAttrTokenID, kSecAttrTokenIDSecureEnclave,
    kSecKeyAlgorithmECIESEncryptionCofactorVariableIVX963SHA256AESGCM, kSecPrivateKeyAttrs,
    kSecUseAuthenticationContext,
};

use super::{Error, ErrorKind, Result, Whose, broken};
use crate::person::identity;

type Table = CFRetained<CFDictionary<CFString, CFType>>;

fn table(entries: &[(&CFString, &CFType)]) -> Table {
    let (keys, values): (Vec<_>, Vec<_>) = entries.iter().copied().unzip();
    CFDictionary::from_slices(&keys, &values)
}

/// What a function of the system gave, or why it gave nothing.
fn given<T>(run: impl FnOnce(*mut *mut CFError) -> Option<T>) -> Result<T> {
    let mut error = null_mut();
    let given = run(&raw mut error);
    // SAFETY: whoever is given an error has to let it go, which this does
    let error = NonNull::new(error).map(|error| unsafe { CFRetained::from_raw(error) });
    given.ok_or_else(|| match error {
        Some(error) if is_refused(&error) => {
            Error::new(ErrorKind::PermissionDenied, "the person was not verified")
        }
        Some(error) if is_missing(&error) => {
            Error::new(ErrorKind::Unsupported, "this Mac has no Secure Enclave")
        }
        Some(error) => {
            let of = error.domain().map(|domain| domain.to_string());
            Error::other(format!("the Secure Enclave says {of:?} {}", error.code()))
        }
        None => broken(),
    })
}

fn is_refused(error: &CFError) -> bool {
    let of = error.domain().map(|domain| domain.to_string());
    of.is_some_and(|of| of == "com.apple.LocalAuthentication") && identity::is_refused(error.code())
}

/// Such as an old Mac with Intel.
fn is_missing(error: &CFError) -> bool {
    let of = error.domain().map(|domain| domain.to_string());
    of.is_some_and(|of| of == "NSOSStatusErrorDomain")
        && error.code() == errSecUnimplemented as isize
}

fn token() -> CFRetained<CFString> {
    CFString::from_static_str("toid")
}

/// The key that the enclave gave out before. It asks with the words of `context` once it is used.
fn key_from(kept: &[u8], context: &LAContext) -> Result<CFRetained<SecKey>> {
    let kept = CFData::from_bytes(kept);
    // SAFETY: Core Foundation takes any object of Objective-C as a value, and holds it as such
    let context = unsafe { &*(&raw const *context).cast::<CFType>() };
    let token = token();
    // SAFETY: these are constants of the system
    let what = unsafe {
        table(&[
            (kSecAttrKeyType, kSecAttrKeyTypeECSECPrimeRandom),
            (kSecAttrKeyClass, kSecAttrKeyClassPrivate),
            (kSecAttrTokenID, kSecAttrTokenIDSecureEnclave),
            (&token, &kept),
            (kSecUseAuthenticationContext, context),
        ])
    };
    let none = CFData::from_bytes(&[]);
    // SAFETY: the table has what such a key wants
    given(|error| unsafe { SecKey::with_data(&none, what.as_opaque(), error) })
}

fn context() -> Retained<LAContext> {
    // SAFETY: `new` takes nothing. Another one each time: one that was verified would not ask again
    unsafe { LAContext::new() }
}

pub fn lock(_: &Whose<'_>, text: &[u8]) -> Result<(Vec<u8>, Vec<u8>)> {
    let flags =
        SecAccessControlCreateFlags::PrivateKeyUsage | SecAccessControlCreateFlags::UserPresence;
    let bits = CFNumber::new_i32(256);
    let no = CFBoolean::new(false);
    // SAFETY: these are constants of the system
    let key = unsafe {
        let access = given(|error| {
            let when = kSecAttrAccessibleWhenUnlockedThisDeviceOnly;
            SecAccessControl::with_flags(None, when, flags, error)
        })?;
        let own = table(&[(kSecAttrIsPermanent, no), (kSecAttrAccessControl, &access)]);
        let what = table(&[
            (kSecAttrKeyType, kSecAttrKeyTypeECSECPrimeRandom),
            (kSecAttrKeySizeInBits, &bits),
            (kSecAttrTokenID, kSecAttrTokenIDSecureEnclave),
            (kSecPrivateKeyAttrs, own.as_opaque()),
        ]);
        given(|error| SecKey::new_random_key(what.as_opaque(), error))?
    };
    // SAFETY: the keys of what a key says of itself are texts
    let said: Table = unsafe {
        let said = key.attributes().ok_or_else(broken)?;
        CFRetained::cast_unchecked(said)
    };
    let kept = said.get(&*token()).ok_or_else(broken)?;
    let kept = kept.downcast::<CFData>().map_err(|_| broken())?.to_vec();
    // Better no secret than one that nobody can open: the key has to come back
    let back = key_from(&kept, &context())?;
    // SAFETY: it only reads the key
    let public = unsafe { back.public_key() }.ok_or_else(broken)?;
    let text = CFData::from_bytes(text);
    // SAFETY: the algorithm is a constant of the system
    let locked = given(|error| unsafe {
        let how = kSecKeyAlgorithmECIESEncryptionCofactorVariableIVX963SHA256AESGCM;
        public.encrypted_data(how, &text, error)
    })?;
    Ok((kept, locked.to_vec()))
}

pub fn unlock(whose: &Whose<'_>, key: &[u8], locked: &[u8]) -> Result<Vec<u8>> {
    let context = context();
    // SAFETY: it is not empty (`Prompt`)
    unsafe { context.setLocalizedReason(&NSString::from_str(whose.prompt)) };
    open(&context, key, locked)
}

/// For a machine without anybody.
#[cfg(test)]
pub fn unlock_unasked(key: &[u8], locked: &[u8]) -> Result<Vec<u8>> {
    let context = context();
    // SAFETY: it only says that nothing may be shown
    unsafe { context.setInteractionNotAllowed(true) };
    open(&context, key, locked)
}

fn open(context: &LAContext, key: &[u8], locked: &[u8]) -> Result<Vec<u8>> {
    let key = key_from(key, context)?;
    let locked = CFData::from_bytes(locked);
    // SAFETY: the algorithm is a constant of the system
    let text = given(|error| unsafe {
        let how = kSecKeyAlgorithmECIESEncryptionCofactorVariableIVX963SHA256AESGCM;
        key.decrypted_data(how, &locked, error)
    })?;
    Ok(text.to_vec())
}
