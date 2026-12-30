//! `NSURLSession`. It tells of what comes on a queue. Only one that does one thing after the other keeps the order (says Apple), and a
//! page that does not read has to hold it up. So each request that runs has a session and a queue to itself, and nobody else waits.
use std::collections::VecDeque;
use std::ptr::{NonNull, null_mut};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::task::{Wake, Waker};
use std::time::Duration;

use block2::DynBlock;
use objc2::rc::Retained;
use objc2::runtime::{NSObject, NSObjectProtocol, ProtocolObject};
use objc2::{AnyThread, DefinedClass, Message, define_class, msg_send};
use objc2_foundation::{
    NSData, NSError, NSHTTPURLResponse, NSInputStream, NSMutableURLRequest, NSOutputStream,
    NSStream, NSString, NSURL, NSURLAuthenticationChallenge, NSURLAuthenticationMethodServerTrust,
    NSURLCredential, NSURLRequest, NSURLRequestCachePolicy, NSURLResponse, NSURLSession,
    NSURLSessionAuthChallengeDisposition, NSURLSessionConfiguration, NSURLSessionDataDelegate,
    NSURLSessionDataTask, NSURLSessionDelegate, NSURLSessionResponseDisposition, NSURLSessionTask,
    NSURLSessionTaskDelegate,
};

use super::{Body, Exchange, Head, Outgoing, latin, taken};

/// So many sessions that nobody uses are kept, with their connections, for the next request to the same server.
const IDLE: usize = 16;
/// So many threads may wait for pages that read slowly. The system has 64 for all of the window, and the others have to go on.
const HELD: usize = 32;
/// Only the page knows how long an answer may take. By itself it would be a minute, and here it is what a session has at most.
const WEEK: f64 = 7.0 * 24.0 * 60.0 * 60.0;

/// Who wants to hear of what a session does now.
type Now = Arc<Mutex<Option<Arc<Exchange>>>>;
fn locked<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// A session for one request at a time.
struct Line {
    /// Where it has been. The connection to there may be open still.
    origin: String,
    session: Retained<NSURLSession>,
    now: Now,
}
fn idle() -> MutexGuard<'static, VecDeque<Line>> {
    static LINES: Mutex<VecDeque<Line>> = Mutex::new(VecDeque::new());
    locked(&LINES)
}
impl Line {
    fn to(origin: String) -> Self {
        let mut idle = idle();
        let known = idle.iter().rposition(|line| line.origin == origin);
        if let Some(line) = known.and_then(|at| idle.remove(at)) {
            return line;
        }
        drop(idle);
        let now = Now::default();
        let session = session(Told {
            origin: origin.clone(),
            now: now.clone(),
        });
        Self {
            origin,
            session,
            now,
        }
    }
    /// The next request may have it.
    fn rest(self) {
        let mut idle = idle();
        idle.push_back(self);
        let oldest = (idle.len() > IDLE).then(|| idle.pop_front()).flatten();
        drop(idle);
        if let Some(line) = oldest {
            // Without this it would stay for as long as the app runs
            line.session.finishTasksAndInvalidate();
        }
    }
}

/// Waits until the page has read enough. To suspend a task (`Watch`) is not enough: about every second time the Mac goes on all the
/// same, and all of the answer would be in memory.
fn hold(exchange: &Exchange) {
    static HOLDING: AtomicUsize = AtomicUsize::new(0);
    if HOLDING.fetch_add(1, Ordering::SeqCst) < HELD {
        pollster::block_on(exchange.room());
    }
    HOLDING.fetch_sub(1, Ordering::SeqCst);
}

/// What the delegate of a session knows.
struct Told {
    origin: String,
    now: Now,
}

define_class!(
    // SAFETY: an NSObject asks nothing of what is made of it, and there is no Drop.
    #[unsafe(super(NSObject))]
    #[name = "OkeruFetches"]
    #[ivars = Told]
    struct Delegate;

    // SAFETY: it asks for nothing.
    unsafe impl NSObjectProtocol for Delegate {}
    // SAFETY: it asks for nothing.
    unsafe impl NSURLSessionDelegate for Delegate {}
    // SAFETY: the functions take what is written there.
    unsafe impl NSURLSessionTaskDelegate for Delegate {
        /// The page follows.
        #[unsafe(method(URLSession:task:willPerformHTTPRedirection:newRequest:completionHandler:))]
        fn leads_on(
            &self,
            _session: &NSURLSession,
            _task: &NSURLSessionTask,
            _response: &NSHTTPURLResponse,
            _request: &NSURLRequest,
            follow: &DynBlock<dyn Fn(*mut NSURLRequest)>,
        ) {
            follow.call((null_mut(),));
        }
        /// Whether to trust a server is for the Mac to say, and so is what a proxy wants. No server gets a password of the person.
        #[unsafe(method(URLSession:task:didReceiveChallenge:completionHandler:))]
        fn is_challenged(
            &self,
            _session: &NSURLSession,
            _task: &NSURLSessionTask,
            challenge: &NSURLAuthenticationChallenge,
            answer: &DynBlock<dyn Fn(NSURLSessionAuthChallengeDisposition, *mut NSURLCredential)>,
        ) {
            let space = challenge.protectionSpace();
            // SAFETY: it is a text of the system that never changes.
            let trust = unsafe { NSURLAuthenticationMethodServerTrust };
            let is_usual = space.isProxy() || *space.authenticationMethod() == *trust;
            let how = if is_usual {
                NSURLSessionAuthChallengeDisposition::PerformDefaultHandling
            } else {
                NSURLSessionAuthChallengeDisposition::RejectProtectionSpace
            };
            answer.call((how, null_mut()));
        }
        /// What was sent in pieces is gone, and cannot be sent again.
        #[unsafe(method(URLSession:task:needNewBodyStream:))]
        fn wants_body_again(
            &self,
            _session: &NSURLSession,
            _task: &NSURLSessionTask,
            answer: &DynBlock<dyn Fn(*mut NSInputStream)>,
        ) {
            answer.call((null_mut(),));
        }
        #[unsafe(method(URLSession:task:didCompleteWithError:))]
        fn has_ended(
            &self,
            session: &NSURLSession,
            _task: &NSURLSessionTask,
            error: Option<&NSError>,
        ) {
            let Told { origin, now } = self.ivars();
            let exchange = locked(now).take();
            // It is the last that is told of a task. The page may ask for the next thing as soon as it hears of the end
            Line {
                origin: origin.clone(),
                session: session.retain(),
                now: now.clone(),
            }
            .rest();
            if let Some(exchange) = exchange {
                exchange.end(match error {
                    None => Ok(()),
                    Some(error) => Err(error.localizedDescription().to_string()),
                });
            }
        }
    }
    // SAFETY: the functions take what is written there.
    unsafe impl NSURLSessionDataDelegate for Delegate {
        #[unsafe(method(URLSession:dataTask:didReceiveResponse:completionHandler:))]
        fn has_head(
            &self,
            _session: &NSURLSession,
            _task: &NSURLSessionDataTask,
            response: &NSURLResponse,
            go_on: &DynBlock<dyn Fn(NSURLSessionResponseDisposition)>,
        ) {
            if let Some(exchange) = self.exchange()
                && let Some(response) = response.downcast_ref::<NSHTTPURLResponse>()
            {
                exchange.has_head(head_of(response));
            }
            go_on.call((NSURLSessionResponseDisposition::Allow,));
        }
        #[unsafe(method(URLSession:dataTask:didReceiveData:))]
        fn has(&self, _session: &NSURLSession, _task: &NSURLSessionDataTask, data: &NSData) {
            if let Some(exchange) = self.exchange() {
                exchange.has(&data.to_vec());
                hold(&exchange);
            }
        }
    }
);

impl Delegate {
    fn exchange(&self) -> Option<Arc<Exchange>> {
        locked(&self.ivars().now).clone()
    }
}

fn head_of(response: &NSHTTPURLResponse) -> Head {
    let fields = response.allHeaderFields();
    let (names, values) = fields.to_vecs();
    let text = |value: &objc2::runtime::AnyObject| {
        let text = value.downcast_ref::<NSString>();
        text.map_or_else(String::new, |text| latin(&text.to_string()))
    };
    let headers = names.iter().zip(&values);
    Head {
        status: u16::try_from(response.statusCode()).unwrap_or_default(),
        // The Mac does not tell it
        status_text: String::new(),
        headers: headers
            .map(|(name, value)| (text(name), text(value)))
            .collect(),
    }
}

fn session(told: Told) -> Retained<NSURLSession> {
    let settings = NSURLSessionConfiguration::ephemeralSessionConfiguration();
    settings.setHTTPCookieStorage(None);
    settings.setHTTPShouldSetCookies(false);
    settings.setURLCredentialStorage(None);
    settings.setURLCache(None);
    settings.setRequestCachePolicy(NSURLRequestCachePolicy::ReloadIgnoringLocalCacheData);
    settings.setTimeoutIntervalForRequest(WEEK);
    let delegate = Delegate::alloc().set_ivars(told);
    // SAFETY: `init` of an NSObject takes nothing and gives the object.
    let delegate: Retained<Delegate> = unsafe { msg_send![super(delegate), init] };
    // SAFETY: without a queue the session makes one, which does one thing after the other.
    unsafe {
        NSURLSession::sessionWithConfiguration_delegate_delegateQueue(
            &settings,
            Some(ProtocolObject::from_ref(&*delegate)),
            None,
        )
    }
}

/// Holds the server up while the page has enough, and ends the task when it wants no more.
struct Watch {
    exchange: Arc<Exchange>,
    task: Retained<NSURLSessionDataTask>,
    is_held: Mutex<bool>,
}
impl Wake for Watch {
    fn wake(self: Arc<Self>) {
        let mut is_held = locked(&self.is_held);
        let (is_stopped, is_over, has_room) = self.exchange.watch(&Waker::from(self.clone()));
        if is_stopped {
            self.task.cancel();
        } else if !is_over && *is_held == has_room {
            *is_held = !has_room;
            if has_room {
                self.task.resume();
            } else {
                self.task.suspend();
            }
        }
    }
}

pub fn begin(outgoing: Outgoing, exchange: Arc<Exchange>) {
    let line = Line::to(outgoing.url.origin());
    let task = match task_of(outgoing, &exchange, &line) {
        Ok(task) => task,
        Err(why) => {
            line.rest();
            return exchange.end(Err(why));
        }
    };
    *locked(&line.now) = Some(exchange.clone());
    task.resume();
    Arc::new(Watch {
        exchange,
        task,
        is_held: Mutex::new(false),
    })
    .wake();
}

fn task_of(
    outgoing: Outgoing,
    exchange: &Arc<Exchange>,
    line: &Line,
) -> Result<Retained<NSURLSessionDataTask>, String> {
    let Outgoing {
        url,
        method,
        headers,
        body,
    } = outgoing;
    let text = NSString::from_str(url.whole());
    let address = NSURL::URLWithString(&text);
    // It reads the address once more, and must not find another server in it
    let wanted = url.host().trim_matches(['[', ']']);
    let address = address.filter(|address| {
        let read = address.host().map(|host| host.to_string());
        read.is_some_and(|host| host.trim_matches(['[', ']']).eq_ignore_ascii_case(wanted))
    });
    let address = address.ok_or("the address cannot be read")?;
    let request = NSMutableURLRequest::requestWithURL(&address);
    request.setHTTPMethod(&NSString::from_str(method.as_str()));
    request.setHTTPShouldHandleCookies(false);
    request.setTimeoutInterval(WEEK);
    let add = |name: &str, value: &str| {
        request.addValue_forHTTPHeaderField(&NSString::from_str(value), &NSString::from_str(name));
    };
    for (name, value) in &headers {
        add(
            name.as_str(),
            value.to_str().map_err(|error| error.to_string())?,
        );
    }
    match body {
        Body::Nothing => {}
        Body::Whole(bytes) => request.setHTTPBody(Some(&NSData::from_vec(bytes))),
        Body::Pieces(length) => {
            if let Some(length) = length {
                add("content-length", &length.to_string());
            }
            request.setHTTPBodyStream(Some(&*stream_from(exchange.clone(), line.now.clone())?));
        }
    }
    Ok(line.session.dataTaskWithRequest(&request))
}

/// It takes what is to be sent from a stream. This one ends where another one is written to.
fn stream_from(exchange: Arc<Exchange>, now: Now) -> Result<Retained<NSInputStream>, String> {
    const ROOM: usize = 1024 * 1024;
    let (mut from, mut into) = (None, None);
    NSStream::getBoundStreamsWithBufferSize_inputStream_outputStream(
        ROOM,
        Some(&mut from),
        Some(&mut into),
    );
    let (Some(from), Some(into)) = (from, into) else {
        return Err("there is no way to send it in pieces".into());
    };
    let into = Writing(into);
    std::thread::spawn(move || {
        let into = into;
        into.0.open();
        while let Some((piece, reply)) = pollster::block_on(exchange.piece()) {
            if !into.write(&piece, &exchange) {
                break;
            }
            taken(reply);
        }
        // Closed now, it would be a proper end, and the server would take what it has for all of it
        let is_there = || {
            let now = locked(&now);
            now.as_ref().is_some_and(|one| Arc::ptr_eq(one, &exchange))
        };
        while exchange.is_over() && is_there() {
            std::thread::sleep(Duration::from_millis(10));
        }
        into.0.close();
    });
    Ok(from)
}
struct Writing(Retained<NSOutputStream>);
// SAFETY: it goes to the one thread that uses it from then on.
unsafe impl Send for Writing {}
impl Writing {
    /// Looks before it writes: to write waits, also when nobody reads any more.
    fn write(&self, piece: &[u8], exchange: &Exchange) -> bool {
        let mut left = piece;
        while !left.is_empty() {
            if exchange.is_over() {
                return false;
            }
            if !self.0.hasSpaceAvailable() {
                std::thread::sleep(Duration::from_millis(2));
                continue;
            }
            // SAFETY: there are as many bytes as is said, and they are only read.
            let written = unsafe {
                self.0
                    .write_maxLength(NonNull::from(left).cast::<u8>(), left.len())
            };
            let written = usize::try_from(written).ok().filter(|written| *written > 0);
            let Some(rest) = written.and_then(|written| left.get(written..)) else {
                return false;
            };
            left = rest;
        }
        true
    }
}
