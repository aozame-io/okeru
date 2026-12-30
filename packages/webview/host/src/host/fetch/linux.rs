//! `libsoup`, which the web view of Linux uses itself, so it is there. All of it is on one thread, where the connections are kept.
use std::cell::RefCell;
use std::ffi::{CStr, c_char};
use std::mem::MaybeUninit;
use std::os::fd::OwnedFd;
use std::os::unix::net::UnixStream;
use std::rc::Rc;
use std::sync::{Arc, LazyLock};
use std::{fmt, future, ptr, thread};

use gtk::gio::prelude::*;
use gtk::gio::{IOStream, InputStream, Socket, SocketConnection};
use gtk::glib;
use gtk::glib::ffi::GFALSE;
use gtk::glib::translate::ToGlibPtr as _;
use gtk::glib::{Bytes, MainContext, MainLoop, Priority};
use soup::prelude::*;
use soup::{Message, MessageFlags, Session, ffi};

use super::asked::{Body, Outgoing};
use super::exchange::letters;
use super::{Exchange, Head, taken};

/// What is read at once.
const PIECE: usize = 64 * 1024;
/// A page that listens to some streams of one server has to be able to ask it for more. By itself it would be 2.
const CONNECTIONS: i32 = 32;

thread_local! {
    // It keeps no cookies and no answers, for nothing here tells it to
    static SESSION: Session = Session::builder()
        .max_conns(CONNECTIONS * 8)
        .max_conns_per_host(CONNECTIONS)
        // Only the page knows how long an answer may take
        .timeout(0)
        .build();
}

fn thread() -> &'static MainContext {
    static THREAD: LazyLock<MainContext> = LazyLock::new(|| {
        let context = MainContext::new();
        let own = context.clone();
        thread::spawn(move || {
            let run = own.with_thread_default(|| MainLoop::new(Some(&own), false).run());
            if let Err(error) = run {
                eprintln!("okeru-webview: {error}");
            }
        });
        context
    });
    &THREAD
}

pub fn begin(outgoing: Outgoing, exchange: Arc<Exchange>) {
    thread().spawn_from_within(async move || {
        exchange.unless_stopped(speak(outgoing, &exchange)).await;
    });
}

async fn speak(outgoing: Outgoing, exchange: &Exchange) -> Result<(), String> {
    let Outgoing {
        url,
        method,
        headers,
        body,
    } = outgoing;
    let message = Message::new(method.as_str(), url.whole()).map_err(said)?;
    // It reads the address once more, and must not find another server in it
    let read = message.uri().and_then(|uri| uri.host());
    let wanted = url.host().trim_matches(['[', ']']);
    if read.is_none_or(|host| !host.eq_ignore_ascii_case(wanted)) {
        return Err("the address cannot be read".into());
    }
    message.set_flags(MessageFlags::NO_REDIRECT);
    if let Some(all) = message.request_headers() {
        for (name, value) in &headers {
            all.append(name.as_str(), value.to_str().map_err(said)?);
        }
    }
    let kind = headers
        .get("content-type")
        .and_then(|kind| kind.to_str().ok());
    let session = SESSION.with(Clone::clone);
    let answer = match body {
        Body::Nothing => receive(&session, &message, exchange).await,
        Body::Whole(bytes) => {
            message.set_request_body_from_bytes(kind, Some(&Bytes::from_owned(bytes)));
            receive(&session, &message, exchange).await
        }
        Body::Pieces(length) => {
            // It takes what is to be sent from a stream, and none can be written to by itself. Two ends of a socket are such a stream
            let (near, far) = UnixStream::pair().map_err(said)?;
            let near = connection(near)?;
            let far = connection(far)?;
            let length = length.map_or(Ok(-1), isize::try_from).map_err(said)?;
            message.set_request_body(kind, Some(&far.input_stream()), length);
            let into = near.output_stream();
            let send = async {
                while let Some((piece, reply)) = exchange.piece().await {
                    let written = into.write_all_future(piece, Priority::DEFAULT).await;
                    if !matches!(written, Ok((_, _, None))) {
                        break;
                    }
                    taken(reply);
                }
                let _ = near.close_future(Priority::DEFAULT).await;
            };
            // The server may answer before it has everything
            let mut receive = std::pin::pin!(receive(&session, &message, exchange));
            let mut send = std::pin::pin!(send);
            let mut is_sending = true;
            // The last here, so it goes before what it is about
            let mut breaks = Breaks::new(&message);
            future::poll_fn(|context| {
                if is_sending {
                    is_sending = send.as_mut().poll(context).is_pending();
                }
                let answered = receive.as_mut().poll(context);
                breaks.is_armed = answered.is_pending();
                answered
            })
            .await
        }
    };
    answer.map_err(|error| error.message().to_owned())
}

/// `libsoup` writes a proper end when it is told to stop in the middle of pieces, and the server would take what it has for all of it. So
/// the connection breaks first, as with a browser.
struct Breaks {
    socket: Rc<RefCell<Option<Socket>>>,
    is_armed: bool,
}

impl Breaks {
    fn new(message: &Message) -> Self {
        // It only tells of connections that are new
        message.set_flags(message.flags() | MessageFlags::NEW_CONNECTION);
        let socket = Rc::<RefCell<Option<Socket>>>::default();
        let found = Rc::clone(&socket);
        // Not with the function that the crate has for it: at first there is no stream yet, and it takes that for a mistake
        message.connect_local("network-event", false, move |about| {
            let stream = about.get(2)?.get::<Option<IOStream>>().ok()??;
            let connection = stream.downcast::<SocketConnection>().ok()?;
            found.replace(Some(connection.socket()));
            None
        });
        Self {
            socket,
            is_armed: true,
        }
    }
}

impl Drop for Breaks {
    fn drop(&mut self) {
        if self.is_armed
            && let Some(socket) = self.socket.take()
        {
            let _ = socket.shutdown(true, true);
        }
    }
}

fn connection(end: UnixStream) -> Result<SocketConnection, String> {
    end.set_nonblocking(true).map_err(said)?;
    let socket = Socket::from_fd(OwnedFd::from(end)).map_err(said)?;
    Ok(socket.connection_factory_create_connection())
}

fn said(error: impl fmt::Display) -> String {
    error.to_string()
}

async fn receive(
    session: &Session,
    message: &Message,
    exchange: &Exchange,
) -> Result<(), glib::Error> {
    let answer: InputStream = session.send_future(message, Priority::DEFAULT).await?;
    exchange.has_head(head_of(message));
    loop {
        exchange.room().await;
        let piece = answer.read_bytes_future(PIECE, Priority::DEFAULT).await?;
        if piece.is_empty() {
            return Ok(());
        }
        exchange.has(&piece);
    }
}

/// Read without the functions of the crate: they take all text for UTF-8, and a server may send anything.
fn head_of(message: &Message) -> Head {
    let text = |text: *const c_char| {
        if text.is_null() {
            return String::new();
        }
        // SAFETY: it is a text of the message, which is there as long as this runs
        letters(unsafe { CStr::from_ptr(text) }.to_bytes())
    };
    let message: *mut ffi::SoupMessage = message.to_glib_none().0;
    let mut headers = vec![];
    // SAFETY: the message is there, and its headers are not changed while this goes through them
    let (status, reason) = unsafe {
        let mut at = MaybeUninit::uninit();
        ffi::soup_message_headers_iter_init(
            at.as_mut_ptr(),
            ffi::soup_message_get_response_headers(message),
        );
        let (mut name, mut value) = (ptr::null(), ptr::null());
        while ffi::soup_message_headers_iter_next(at.as_mut_ptr(), &raw mut name, &raw mut value)
            != GFALSE
        {
            headers.push((text(name), text(value)));
        }
        (
            ffi::soup_message_get_status(message),
            ffi::soup_message_get_reason_phrase(message),
        )
    };
    Head {
        status: u16::try_from(status).unwrap_or_default(),
        status_text: text(reason),
        headers,
    }
}
