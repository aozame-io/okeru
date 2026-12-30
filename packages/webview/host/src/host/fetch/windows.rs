//! `WinHTTP`. It tells of each step on some thread of its own, which wakes the one of the request. The certificates and the proxies are
//! those of Windows.
#[path = "windows/head.rs"]
mod head;
#[path = "windows/steps.rs"]
mod steps;
use std::cell::UnsafeCell;
use std::fmt::Write as _;
use std::sync::{Arc, Mutex, OnceLock};

use head::head_of;
use steps::{Handle, Steps, hear, reason};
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

use super::asked::{Body, Outgoing};
use super::{Exchange, WebAddress, taken};

/// What is read at once.
const PIECE: u32 = 64 * 1024;
/// How long it tries to reach a server, in milliseconds.
const REACH: i32 = 60_000;
/// How it may encrypt. By itself, Windows 10 would also take ways that are long broken.
const SAFE: u32 = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2;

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
