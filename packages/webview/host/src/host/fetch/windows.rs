//! `WinHTTP`. It tells of each step on some thread of its own, which wakes the one of the request. The certificates and the proxies are
//! those of Windows.
use std::cell::UnsafeCell;
use std::ffi::c_void;
use std::fmt::Write as _;
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError};
use std::task::{Poll, Waker};

#[cfg_attr(
    not(test),
    expect(
        clippy::wildcard_imports,
        reason = "dozens of names, and all of them say where they are from"
    )
)]
use windows::Win32::Networking::WinHttp::*;
use windows::core::{HSTRING, PCWSTR};
use wry::http::Method;

use super::{Body, Exchange, Head, Outgoing, WebAddress, latin, taken};

/// What is read at once.
const PIECE: u32 = 64 * 1024;
/// How long it tries to reach a server, in milliseconds.
const REACH: i32 = 60_000;
/// How it may encrypt. By itself, Windows 10 would also take ways that are long broken.
const SAFE: u32 = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2;

/// What a step came to: a number of bytes, or the number of an error.
type Came = Result<u32, u32>;
/// It is there until Windows has said that it does not use the request any more. Until then Windows may write into it.
struct Steps {
    now: Mutex<(Option<Came>, Option<Waker>)>,
    /// What is read. Windows writes into it only between the question and the answer, and nobody looks at it then.
    into: UnsafeCell<Vec<u8>>,
    /// What is sent. It stays as it is until the next piece.
    from: Mutex<Vec<u8>>,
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
    async fn done(&self, began: windows::core::Result<()>) -> Result<u32, String> {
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
    fn keep(&self, bytes: Vec<u8>) -> (*const c_void, u32) {
        let mut from = self.from.lock().unwrap_or_else(PoisonError::into_inner);
        *from = bytes;
        (
            from.as_ptr().cast(),
            u32::try_from(from.len()).unwrap_or(u32::MAX),
        )
    }
}
/// Windows has texts for these only in a file of its own.
fn reason(number: u32) -> String {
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
unsafe extern "system" fn hear(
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
struct Handle(*mut c_void);
// SAFETY: WinHTTP takes its handles from any thread.
unsafe impl Send for Handle {}
// SAFETY: the same.
unsafe impl Sync for Handle {}
impl Handle {
    fn new(handle: *mut c_void) -> Result<Self, String> {
        if handle.is_null() {
            let error = windows::core::Error::from_thread();
            return Err(reason(error.code().0.cast_unsigned() & 0xffff));
        }
        Ok(Self(handle))
    }
    fn set(&self, option: u32, value: u32) -> windows::core::Result<()> {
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

fn session() -> Result<&'static Handle, String> {
    static SESSION: OnceLock<Result<Handle, String>> = OnceLock::new();
    let session = SESSION.get_or_init(|| {
        // SAFETY: all texts end where they should, or are not there.
        let session = Handle::new(unsafe {
            WinHttpOpen(
                PCWSTR::null(),
                WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
                PCWSTR::null(),
                PCWSTR::null(),
                WINHTTP_FLAG_ASYNC,
            )
        })?;
        // SAFETY: the function is there as long as the program is.
        unsafe {
            WinHttpSetStatusCallback(
                session.0,
                Some(hear),
                WINHTTP_CALLBACK_FLAG_ALL_NOTIFICATIONS,
                0,
            );
            // Only the page knows how long an answer may take. By itself it would be half a minute
            WinHttpSetTimeouts(session.0, 0, REACH, 0, 0).map_err(|error| error.message())?;
        }
        // Older ones do not know the newest
        session
            .set(
                WINHTTP_OPTION_SECURE_PROTOCOLS,
                SAFE | WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3,
            )
            .or_else(|_| session.set(WINHTTP_OPTION_SECURE_PROTOCOLS, SAFE))
            .map_err(|error| error.message())?;
        let _ = session.set(WINHTTP_OPTION_RECEIVE_RESPONSE_TIMEOUT, u32::MAX);
        // Older ones do not have it, and get it as it is
        let all = WINHTTP_DECOMPRESSION_FLAG_GZIP | WINHTTP_DECOMPRESSION_FLAG_DEFLATE;
        let _ = session.set(WINHTTP_OPTION_DECOMPRESSION, all);
        Ok(session)
    });
    session.as_ref().map_err(Clone::clone)
}

pub fn begin(outgoing: Outgoing, exchange: Arc<Exchange>) {
    std::thread::spawn(move || {
        pollster::block_on(exchange.unless_stopped(speak(outgoing, &exchange)));
    });
}

/// A request that nothing has been sent of. The connection is closed after it.
struct Opened {
    request: Handle,
    _connection: Handle,
}
fn open(url: &WebAddress, method: &Method, is_chunked: bool) -> Result<Opened, String> {
    let session = session()?;
    // SAFETY: the session is there, and the text ends where it should.
    let connection = Handle::new(unsafe {
        WinHttpConnect(session.0, &HSTRING::from(url.host()), url.port(), 0)
    })?;
    let secure = if url.is_secure() {
        WINHTTP_FLAG_SECURE
    } else {
        WINHTTP_OPEN_REQUEST_FLAGS(0)
    };
    // SAFETY: the connection is there, and all texts end where they should, or are not there.
    let request = Handle::new(unsafe {
        WinHttpOpenRequest(
            connection.0,
            &HSTRING::from(method.as_str()),
            &HSTRING::from(url.path()),
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            // The address is written as it is to be sent
            secure | WINHTTP_FLAG_ESCAPE_DISABLE | WINHTTP_FLAG_ESCAPE_DISABLE_QUERY,
        )
    })?;
    let set = |option, value| {
        let set = request.set(option, value);
        set.map_err(|error| reason(error.code().0.cast_unsigned() & 0xffff))
    };
    // The rule below does not count for `localhost` and for addresses of numbers. No proxy stands in front of those
    let and_login = if url.is_at_home() {
        WINHTTP_DISABLE_AUTHENTICATION
    } else {
        0
    };
    set(
        WINHTTP_OPTION_DISABLE_FEATURE,
        WINHTTP_DISABLE_COOKIES | WINHTTP_DISABLE_REDIRECTS | and_login,
    )?;
    // No server gets the name and the password that the person has logged in to Windows with. A proxy at work may ask for them
    if set(
        WINHTTP_OPTION_AUTOLOGON_POLICY,
        WINHTTP_AUTOLOGON_SECURITY_LEVEL_PROXY_ONLY,
    )
    .is_err()
    {
        set(
            WINHTTP_OPTION_AUTOLOGON_POLICY,
            WINHTTP_AUTOLOGON_SECURITY_LEVEL_HIGH,
        )?;
    }
    if url.is_secure() {
        // SAFETY: nothing says that there is no certificate, for a server that would like one
        let _ =
            unsafe { WinHttpSetOption(Some(request.0), WINHTTP_OPTION_CLIENT_CERT_CONTEXT, None) };
        // HTTP/2 has no chunks, and WinHTTP leaves it to its user to write them
        if !is_chunked {
            let _ = request.set(
                WINHTTP_OPTION_ENABLE_HTTP_PROTOCOL,
                WINHTTP_PROTOCOL_FLAG_HTTP2,
            );
        }
    }
    Ok(Opened {
        request,
        _connection: connection,
    })
}

async fn speak(outgoing: Outgoing, exchange: &Exchange) -> Result<(), String> {
    let Outgoing {
        url,
        method,
        headers,
        body,
    } = outgoing;
    let is_chunked = matches!(body, Body::Pieces(None));
    let Opened { request, .. } = &open(&url, &method, is_chunked)?;
    let steps = Arc::new(Steps {
        now: Mutex::default(),
        into: UnsafeCell::new(vec![0; PIECE as usize]),
        from: Mutex::default(),
    });
    let context = Arc::into_raw(steps.clone()) as usize;
    // SAFETY: the context stays until the last word about the request, which gives it back.
    let given = unsafe {
        WinHttpSetOption(
            Some(request.0),
            WINHTTP_OPTION_CONTEXT_VALUE,
            Some(&context.to_ne_bytes()),
        )
    };
    if let Err(error) = given {
        // SAFETY: nobody else has it.
        drop(unsafe { Arc::from_raw(context as *const Steps) });
        return Err(error.message());
    }

    let mut lines = String::new();
    for (name, value) in &headers {
        let value = value.to_str().map_err(|error| error.to_string())?;
        let _ = write!(lines, "{name}: {value}\r\n");
    }
    // How many bytes go with the question, and how many there are in all
    let (bytes, length, all) = match &body {
        Body::Pieces(Some(all)) => match u32::try_from(*all) {
            Ok(all) if all > 0 => (None, 0, all),
            // It takes no larger number
            _ => {
                let _ = write!(lines, "content-length: {all}\r\n");
                (None, 0, 0)
            }
        },
        Body::Pieces(None) => {
            lines += "transfer-encoding: chunked\r\n";
            (None, 0, 0)
        }
        Body::Nothing => (None, 0, 0),
        Body::Whole(bytes) => {
            let (at, length) = steps.keep(bytes.clone());
            (Some(at), length, length)
        }
    };
    let lines: Vec<u16> = lines.encode_utf16().collect();
    let lines = (!lines.is_empty()).then_some(lines.as_slice());
    // SAFETY: WinHTTP copies the headers. What is sent stays in the steps for as long as it is used.
    let began = unsafe { WinHttpSendRequest(request.0, lines, bytes, length, all, context) };
    steps.done(began).await?;

    if matches!(body, Body::Pieces(_)) {
        while let Some((piece, reply)) = exchange.piece().await {
            if piece.is_empty() {
                // As a chunk it would be the end
            } else if is_chunked {
                let mut chunk = format!("{:x}\r\n", piece.len()).into_bytes();
                chunk.extend_from_slice(&piece);
                chunk.extend_from_slice(b"\r\n");
                write(request, &steps, chunk).await?;
            } else {
                write(request, &steps, piece).await?;
            }
            taken(reply);
        }
        if is_chunked {
            write(request, &steps, b"0\r\n\r\n".to_vec()).await?;
        }
    }
    receive(request, &steps, exchange).await
}

async fn receive(request: &Handle, steps: &Steps, exchange: &Exchange) -> Result<(), String> {
    // SAFETY: the request is there.
    let began = unsafe { WinHttpReceiveResponse(request.0, std::ptr::null_mut()) };
    steps.done(began).await?;
    exchange.has_head(head_of(request)?);
    loop {
        exchange.room().await;
        // SAFETY: the request is there, and the answer goes to `hear`.
        let began = unsafe { WinHttpQueryDataAvailable(request.0, std::ptr::null_mut()) };
        let available = steps.done(began).await?;
        if available == 0 {
            return Ok(());
        }
        let wanted = available.min(PIECE);
        // SAFETY: there is room for as much, and nobody looks at it until Windows has said that it is done.
        let began = unsafe {
            WinHttpReadData(
                request.0,
                (*steps.into.get()).as_mut_ptr().cast(),
                wanted,
                std::ptr::null_mut(),
            )
        };
        let read = steps.done(began).await? as usize;
        // SAFETY: Windows is done with it, and nothing else has begun.
        let into = unsafe { &*steps.into.get() };
        exchange.has(into.get(..read).unwrap_or_default());
    }
}

async fn write(request: &Handle, steps: &Steps, bytes: Vec<u8>) -> Result<(), String> {
    let (at, length) = steps.keep(bytes);
    // SAFETY: the bytes stay in the steps until the next ones come, which is after this is done.
    let began = unsafe { WinHttpWriteData(request.0, Some(at), length, std::ptr::null_mut()) };
    steps.done(began).await.map(drop)
}

/// `HTTP/1.1 200 OK`, and then a line for each header.
fn head_of(request: &Handle) -> Result<Head, String> {
    let mut length = 0;
    let query = |into: Option<*mut c_void>, length: &mut u32| {
        // SAFETY: there is room for as many bytes as `length` says. Without any, it says how many there are.
        unsafe {
            WinHttpQueryHeaders(
                request.0,
                WINHTTP_QUERY_RAW_HEADERS_CRLF,
                PCWSTR::null(),
                into,
                length,
                std::ptr::null_mut(),
            )
        }
    };
    let _ = query(None, &mut length);
    let mut text = vec![0_u16; length as usize / 2 + 1];
    query(Some(text.as_mut_ptr().cast()), &mut length).map_err(|error| error.message())?;
    text.truncate(length as usize / 2);
    let text = latin(&String::from_utf16_lossy(&text));
    let mut lines = text.split("\r\n");
    let mut first = lines.next().unwrap_or_default().splitn(3, ' ').skip(1);
    let status = first.next().and_then(|status| status.parse().ok());
    Ok(Head {
        status: status.ok_or("the server gave an answer that cannot be read")?,
        status_text: first.next().unwrap_or_default().to_owned(),
        headers: lines
            .filter_map(|line| line.split_once(':'))
            .map(|(name, value)| (name.to_owned(), value.trim().to_owned()))
            .collect(),
    })
}
