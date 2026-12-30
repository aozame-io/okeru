//! Passwords and the like, in the place that each system has for them: the keychain of a Mac, the credentials of Windows, and on Linux
//! whatever keeps the secrets of the desktop. What they are never goes into a message or an error, and never into a file of ours: where
//! there is no such place, nothing is kept.
use std::io::{Error, Result};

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
    fn try_from(text: String) -> std::result::Result<Self, &'static str> {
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
    pub fn read(body: &[u8]) -> std::result::Result<Self, String> {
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

#[cfg(target_os = "macos")]
#[expect(
    non_upper_case_globals,
    reason = "the constants of the system are written so"
)]
mod system {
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
}

#[cfg(windows)]
mod system {
    use windows::Win32::Foundation::ERROR_NOT_FOUND;
    use windows::Win32::Security::Credentials::{
        CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredDeleteW, CredFree,
        CredReadW, CredWriteW,
    };
    use windows::core::{HSTRING, PWSTR};

    use super::{Error, Result};

    /// An id has no `/`, so no other app has the same.
    fn target(id: &str, name: &str) -> HSTRING {
        format!("{id}/{name}").into()
    }
    /// Nothing when there is no such entry.
    fn found(said: windows::core::Result<()>) -> Result<Option<()>> {
        match said {
            Ok(()) => Ok(Some(())),
            Err(error) if error.code() == ERROR_NOT_FOUND.to_hresult() => Ok(None),
            Err(error) => Err(Error::other(error.message())),
        }
    }

    pub fn get(id: &str, name: &str) -> Result<Option<Vec<u8>>> {
        let mut entry = std::ptr::null_mut();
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
                std::slice::from_raw_parts(from, size as usize).to_vec()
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
}

/// With `libsecret`, which asks whatever keeps the secrets of the desktop (GNOME Keyring, `KWallet`) and has the person unlock it. The web
/// view uses it too, so it is there already.
#[cfg(target_os = "linux")]
mod system {
    use std::ffi::{CStr, CString, c_char, c_int, c_void};
    use std::io::ErrorKind;
    use std::ptr::{null, null_mut};
    use std::sync::OnceLock;

    use gtk::glib;
    use gtk::glib::translate::from_glib_full;
    use libloading::{Library, Symbol};

    use super::{Error, Result};

    #[repr(C)]
    struct Attribute {
        name: *const c_char,
        kind: c_int,
    }
    /// `SecretSchema` of `libsecret`. An attribute without a name is the end of them.
    #[repr(C)]
    struct Schema {
        name: *const c_char,
        flags: c_int,
        attributes: [Attribute; 32],
        reserved: c_int,
        reserved_more: [*const c_void; 7],
    }
    // SAFETY: it points only to words of this program, and nobody writes to it
    unsafe impl Sync for Schema {}
    const APP: &CStr = c"app";
    const NAME: &CStr = c"name";
    static SCHEMA: Schema = {
        let mut attributes = [const {
            Attribute {
                name: null(),
                kind: 0,
            }
        }; 32];
        attributes[0].name = APP.as_ptr();
        attributes[1].name = NAME.as_ptr();
        Schema {
            name: c"io.github.aozame-io.okeru".as_ptr(),
            flags: 0,
            attributes,
            reserved: 0,
            reserved_more: [null(); 7],
        }
    };
    type Of = *const Schema;
    type Cancel = *mut c_void;
    type Failure = *mut *mut glib::ffi::GError;
    type Store = unsafe extern "C" fn(
        Of,
        *const c_char,
        *const c_char,
        *const c_char,
        Cancel,
        Failure,
        ...
    ) -> c_int;
    type Lookup = unsafe extern "C" fn(Of, Cancel, Failure, ...) -> *mut c_char;
    type Clear = unsafe extern "C" fn(Of, Cancel, Failure, ...) -> c_int;
    type Free = unsafe extern "C" fn(*mut c_char);

    fn library() -> Result<&'static Library> {
        static LIBRARY: OnceLock<Option<Library>> = OnceLock::new();
        // SAFETY: opening it does nothing more
        let library = LIBRARY.get_or_init(|| unsafe { Library::new("libsecret-1.so.0") }.ok());
        library.as_ref().ok_or_else(|| nowhere("no libsecret"))
    }
    /// # Safety `T` has to be the form of the function.
    unsafe fn function<T>(name: &CStr) -> Result<Symbol<'static, T>> {
        // SAFETY: whoever calls this says so
        unsafe { library()?.get(name.to_bytes_with_nul()) }.map_err(Error::other)
    }
    fn nowhere(why: &str) -> Error {
        let text = format!("this computer has no place for secrets: {why}");
        Error::new(ErrorKind::Unsupported, text)
    }
    fn word(text: impl Into<Vec<u8>>) -> Result<CString> {
        CString::new(text).map_err(|_| ErrorKind::InvalidInput.into())
    }
    fn done(error: *mut glib::ffi::GError) -> Result<()> {
        if error.is_null() {
            return Ok(());
        }
        // SAFETY: whoever is given an error has to free it, which this does
        let error: glib::Error = unsafe { from_glib_full(error) };
        // Its own errors are of what is there. All others are of the bus, on which nobody answers
        Err(if error.domain().as_str() == "secret-error" {
            Error::new(ErrorKind::PermissionDenied, error.message())
        } else {
            nowhere(error.message())
        })
    }

    pub fn get(id: &str, name: &str) -> Result<Option<Vec<u8>>> {
        let (id, name) = (word(id)?, word(name)?);
        let mut error = null_mut();
        // SAFETY: the forms are those of libsecret/secret-password.h. The words live until the calls are over
        unsafe {
            let lookup = function::<Lookup>(c"secret_password_lookup_sync")?;
            let free = function::<Free>(c"secret_password_free")?;
            let found = lookup(
                &raw const SCHEMA,
                null_mut(),
                &raw mut error,
                APP.as_ptr(),
                id.as_ptr(),
                NAME.as_ptr(),
                name.as_ptr(),
                null::<c_char>(),
            );
            done(error)?;
            if found.is_null() {
                return Ok(None);
            }
            let text = CStr::from_ptr(found).to_bytes().to_vec();
            free(found);
            Ok(Some(text))
        }
    }
    pub fn set(id: &str, app: &str, name: &str, text: &[u8]) -> Result<()> {
        // What the person sees in the list of what is kept
        let label = word(format!("{app}: {name}"))?;
        let (id, name, text) = (word(id)?, word(name)?, word(text)?);
        let mut error = null_mut();
        // SAFETY: as above
        unsafe {
            function::<Store>(c"secret_password_store_sync")?(
                &raw const SCHEMA,
                null(),
                label.as_ptr(),
                text.as_ptr(),
                null_mut(),
                &raw mut error,
                APP.as_ptr(),
                id.as_ptr(),
                NAME.as_ptr(),
                name.as_ptr(),
                null::<c_char>(),
            );
        }
        done(error)
    }
    pub fn remove(id: &str, name: &str) -> Result<()> {
        let (id, name) = (word(id)?, word(name)?);
        let mut error = null_mut();
        // SAFETY: as above
        unsafe {
            function::<Clear>(c"secret_password_clear_sync")?(
                &raw const SCHEMA,
                null_mut(),
                &raw mut error,
                APP.as_ptr(),
                id.as_ptr(),
                NAME.as_ptr(),
                name.as_ptr(),
                null::<c_char>(),
            );
        }
        done(error)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_error_does_not_have_the_secret() {
        let long = "hunter2".repeat(400);
        for wrong in [
            r#""hunter2""#.to_owned(),
            r#"{ "name": "", "text": "hunter2" }"#.to_owned(),
            r#"{ "name": "a", "text": ["hunter2"] }"#.to_owned(),
            r#"{ "name": "a", "text": "hunter2\u0000" }"#.to_owned(),
            format!(r#"{{ "name": "a", "text": "{long}" }}"#),
        ] {
            let error = Secret::read(wrong.as_bytes()).err().unwrap_or_default();
            assert!(error.contains("2560") && !error.contains("hunter2"));
        }
        Secret::read(br#"{ "name": "a", "text": null }"#).unwrap();
    }
}
