//! Secrets that nobody gets before the person at the computer has shown who they are, as in `identity.rs`. That is no question which this
//! program asks and could leave out: what is kept is locked, and the system opens it only for the person. A Mac has the key in its Secure
//! Enclave, and Windows makes it anew from what Windows Hello signs.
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

/// `seal` has said no before it comes here.
#[cfg(target_os = "linux")]
mod system {
    use super::{Error, ErrorKind, Result, Whose};

    pub fn lock(_: &Whose<'_>, _: &[u8]) -> Result<(Vec<u8>, Vec<u8>)> {
        Err(Error::from(ErrorKind::Unsupported))
    }
    pub fn unlock(_: &Whose<'_>, _: &[u8], _: &[u8]) -> Result<Vec<u8>> {
        Err(Error::from(ErrorKind::Unsupported))
    }
}

/// A key for each secret, made in the Secure Enclave, which never gives it away. Anybody can lock with it, and only the person can open.
/// The keychain would keep such a key only for an app with a profile of Apple. So the key lies beside the secret, in the form in which the
/// enclave gives it out (`toid`), which only the enclave of this Mac can read. `CryptoKit` gives the same as `dataRepresentation`.
#[cfg(target_os = "macos")]
mod system {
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
        of.is_some_and(|of| of == "com.apple.LocalAuthentication")
            && identity::is_refused(error.code())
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
        let flags = SecAccessControlCreateFlags::PrivateKeyUsage
            | SecAccessControlCreateFlags::UserPresence;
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
}

/// Windows Hello has one key for the app, which only signs. It signs the same bytes in the same way each time (RSA, PKCS #1 v1.5), so what
/// it signed is as good as a key. So the person is asked when a secret is put away, too. Windows takes no words for what it asks.
#[cfg(windows)]
mod system {
    use windows::Security::Credentials::{
        KeyCredential, KeyCredentialCreationOption, KeyCredentialManager, KeyCredentialStatus,
    };
    use windows::Security::Cryptography::Core::{
        CryptographicEngine, CryptographicKey, HashAlgorithmNames, HashAlgorithmProvider,
        SymmetricAlgorithmNames, SymmetricKeyAlgorithmProvider,
    };
    use windows::Security::Cryptography::CryptographicBuffer;
    use windows::Storage::Streams::IBuffer;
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
    fn wrong(error: &windows::core::Error) -> Error {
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
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_joined_comes_apart_again() {
        let all = joined(&[b"open", b""], b"rest").unwrap();
        assert!(is(&all) && !is("ÿ".as_bytes()) && !is(b""));
        let (first, rest) = part(all.strip_prefix(&MARK).unwrap()).unwrap();
        let (second, rest) = part(rest).unwrap();
        assert_eq!(
            (first, second, rest),
            (&b"open"[..], &b""[..], &b"rest"[..])
        );
        assert!(part(&[0]).is_err() && part(&[0, 2, 1]).is_err());
    }

    /// A machine without anybody can lock, and has to be refused when it opens.
    #[cfg(target_os = "macos")]
    #[test]
    fn the_enclave_locks_without_asking_and_does_not_open() {
        if !crate::person::identity::can() {
            return;
        }
        let whose = Whose {
            id: "io.example.app",
            name: "a",
            prompt: "try it",
        };
        let (key, locked) = match system::lock(&whose, "秘密".as_bytes()) {
            Err(error) if error.kind() == ErrorKind::Unsupported => return,
            said => said.unwrap(),
        };
        assert!(!key.is_empty() && !locked.windows(6).any(|part| part == "秘密".as_bytes()));
        system::unlock_unasked(&key, &locked).unwrap_err();
    }

    #[cfg(windows)]
    #[test]
    fn only_the_same_signature_opens() {
        use windows::Security::Cryptography::CryptographicBuffer;
        let of = |name| Whose {
            id: "io.example.app",
            name,
            prompt: "try it",
        };
        let signature = |last: u8| CryptographicBuffer::CreateFromByteArray(&[last; 256]).unwrap();
        let text = "秘密".as_bytes();
        let locked = system::lock_with(&signature(1), &of("a"), text).unwrap();
        let open = |last, name| system::unlock_with(&signature(last), &of(name), &locked);
        assert_eq!(open(1, "a").unwrap(), text);
        assert!(open(2, "a").is_err() && open(1, "b").is_err());
        let empty = system::lock_with(&signature(1), &of("a"), b"").unwrap();
        let empty = system::unlock_with(&signature(1), &of("a"), &empty);
        assert_eq!(empty.unwrap(), b"");
    }
}
