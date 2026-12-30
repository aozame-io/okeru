//! The steps of `WinHTTP`, which tells on another thread when one is done.
use std::cell::UnsafeCell;
use std::ffi::c_void;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::task::{Poll, Waker};

#[cfg_attr(
    not(test),
    expect(
        clippy::wildcard_imports,
        reason = "dozens of names, and all of them say where they are from"
    )
)]
use windows::Win32::Networking::WinHttp::*;

/// What a step came to: a number of bytes, or the number of an error.
type Came = Result<u32, u32>;
/// It is there until Windows has said that it does not use the request any more. Until then Windows may write into it.
pub(super) struct Steps {
    pub(super) now: Mutex<(Option<Came>, Option<Waker>)>,
    /// What is read. Windows writes into it only between the question and the answer, and nobody looks at it then.
    pub(super) into: UnsafeCell<Vec<u8>>,
    /// What is sent. It stays as it is until the next piece.
    pub(super) from: Mutex<Vec<u8>>,
}
// SAFETY: `into` is only used in turns, as is said there.
unsafe impl Sync for Steps {}
impl Steps {
    fn now(&self) -> MutexGuard<'_, (Option<Came>, Option<Waker>)> {
        self.now.lock().unwrap_or_else(PoisonError::into_inner)
    }
    fn came(&self, came: Came) {
        let mut now = self.now();
        now.0 = Some(came);
        let waker = now.1.take();
        drop(now);
        if let Some(waker) = waker {
            waker.wake();
        }
    }
    /// Waits for the step that has just begun.
    pub(super) async fn done(&self, began: windows::core::Result<()>) -> Result<u32, String> {
        began.map_err(|error| reason(error.code().0.cast_unsigned() & 0xffff))?;
        let came = std::future::poll_fn(|context| {
            let mut now = self.now();
            if let Some(came) = now.0.take() {
                return Poll::Ready(came);
            }
            now.1 = Some(context.waker().clone());
            Poll::Pending
        });
        came.await.map_err(reason)
    }
    /// Keeps the bytes where they are while Windows sends them.
    pub(super) fn keep(&self, bytes: Vec<u8>) -> (*const c_void, u32) {
        let mut from = self.from.lock().unwrap_or_else(PoisonError::into_inner);
        *from = bytes;
        (
            from.as_ptr().cast(),
            u32::try_from(from.len()).unwrap_or(u32::MAX),
        )
    }
}
/// Windows has texts for these only in a file of its own.
pub(super) fn reason(number: u32) -> String {
    let why = match number {
        12002 => "the server did not answer in time",
        12005 | 12006 => "the address cannot be read",
        12007 => "there is no server of this name",
        12029 => "the server cannot be reached",
        12030 => "the connection was closed",
        12044 => "the server wants a certificate of the client",
        12152 => "the server gave an answer that cannot be read",
        12175 => {
            "the certificate of the server is not trusted, or there is no way to encrypt that both know"
        }
        _ => "there was an error of the network",
    };
    format!("{why} (WinHTTP {number})")
}

/// # Safety
/// Only Windows calls it. The context is what `speak` has given, or nothing.
pub(super) unsafe extern "system" fn hear(
    _: *mut c_void,
    context: usize,
    what: u32,
    about: *mut c_void,
    length: u32,
) {
    let steps = context as *const Steps;
    if steps.is_null() {
        return;
    }
    if what == WINHTTP_CALLBACK_STATUS_HANDLE_CLOSING {
        // SAFETY: it is the last word about this request, so what was given with it is taken back once.
        drop(unsafe { Arc::from_raw(steps) });
        return;
    }
    // SAFETY: it is there until the last word, and stays until this has returned, too.
    let steps = unsafe {
        Arc::increment_strong_count(steps);
        Arc::from_raw(steps)
    };
    // SAFETY: with these two, Windows gives a number.
    let number = || unsafe { about.cast::<u32>().read_unaligned() };
    match what {
        WINHTTP_CALLBACK_STATUS_SENDREQUEST_COMPLETE
        | WINHTTP_CALLBACK_STATUS_HEADERS_AVAILABLE => steps.came(Ok(0)),
        WINHTTP_CALLBACK_STATUS_WRITE_COMPLETE | WINHTTP_CALLBACK_STATUS_DATA_AVAILABLE => {
            steps.came(Ok(number()));
        }
        WINHTTP_CALLBACK_STATUS_READ_COMPLETE => steps.came(Ok(length)),
        WINHTTP_CALLBACK_STATUS_REQUEST_ERROR => {
            // SAFETY: with this one, Windows gives such a result.
            let result = unsafe { about.cast::<WINHTTP_ASYNC_RESULT>().read_unaligned() };
            steps.came(Err(result.dwError));
        }
        _ => {}
    }
}

/// Of a session, a connection or a request. It is closed when nobody holds it.
pub(super) struct Handle(pub(super) *mut c_void);
// SAFETY: WinHTTP takes its handles from any thread.
unsafe impl Send for Handle {}
// SAFETY: the same.
unsafe impl Sync for Handle {}
impl Handle {
    pub(super) fn new(handle: *mut c_void) -> Result<Self, String> {
        if handle.is_null() {
            let error = windows::core::Error::from_thread();
            return Err(reason(error.code().0.cast_unsigned() & 0xffff));
        }
        Ok(Self(handle))
    }
    pub(super) fn set(&self, option: u32, value: u32) -> windows::core::Result<()> {
        // SAFETY: the handle is there, and each option that is set this way takes a number of 32 bits.
        unsafe { WinHttpSetOption(Some(self.0), option, Some(&value.to_ne_bytes())) }
    }
}
impl Drop for Handle {
    fn drop(&mut self) {
        // SAFETY: it was opened, and is closed only here.
        let _ = unsafe { WinHttpCloseHandle(self.0) };
    }
}
