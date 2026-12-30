//! With `libsecret`, which asks whatever keeps the secrets of the desktop (GNOME Keyring, `KWallet`) and has the person unlock it. The web
//! view uses it too, so it is there already.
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
