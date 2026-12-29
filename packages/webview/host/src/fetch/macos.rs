//! `NSURLSession`. It tells of what comes on threads of the system. For one task that is one thing after the other: the next one waits
//! until the one before has returned, and so does the server.
use super::{Body, Exchange, Head, Outgoing, latin, taken};
use block2::DynBlock;
use objc2::rc::Retained;
use objc2::runtime::{NSObject, NSObjectProtocol, ProtocolObject};
use objc2::{AnyThread, define_class, msg_send};
use objc2_foundation::{
    NSData, NSError, NSHTTPURLResponse, NSInputStream, NSMutableURLRequest, NSOperationQueue,
    NSOutputStream, NSStream, NSString, NSURL, NSURLAuthenticationChallenge,
    NSURLAuthenticationMethodServerTrust, NSURLCredential, NSURLRequest, NSURLRequestCachePolicy,
    NSURLResponse, NSURLSession, NSURLSessionAuthChallengeDisposition, NSURLSessionConfiguration,
    NSURLSessionDataDelegate, NSURLSessionDataTask, NSURLSessionDelegate,
    NSURLSessionResponseDisposition, NSURLSessionTask, NSURLSessionTaskDelegate,
};
use std::collections::HashMap;
use std::ptr::{NonNull, null_mut};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError};
use std::task::{Wake, Waker};
use std::time::Duration;

/// A page that listens to some streams of one server has to be able to ask it for more. By itself it would be 6.
const CONNECTIONS: isize = 32;
/// So many threads tell of what comes. The system has 64 for all of the window.
const THREADS: isize = 48;
/// So many of them may wait for a page that reads slowly. The others have to go on, for the page may want something else first.
const HELD: usize = 32;
/// Only the page knows how long an answer may take. By itself it would be a minute, and here it is what a session has at most.
const WEEK: f64 = 7.0 * 24.0 * 60.0 * 60.0;

/// Who wants to hear of which task.
type Tasks = HashMap<usize, Arc<Exchange>>;
fn tasks() -> MutexGuard<'static, Tasks> {
    static TASKS: OnceLock<Mutex<Tasks>> = OnceLock::new();
    let tasks = TASKS.get_or_init(Mutex::default);
    tasks.lock().unwrap_or_else(PoisonError::into_inner)
}
fn exchange_of(task: &NSURLSessionTask) -> Option<Arc<Exchange>> {
    tasks().get(&task.taskIdentifier()).cloned()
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

/// Whether the Mac still does something about it.
fn is_there(exchange: &Arc<Exchange>) -> bool {
    tasks().values().any(|one| Arc::ptr_eq(one, exchange))
}

define_class!(
    // SAFETY: an NSObject asks nothing of what is made of it, and there is no Drop.
    #[unsafe(super(NSObject))]
    #[name = "OkeruFetches"]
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
            _session: &NSURLSession,
            task: &NSURLSessionTask,
            error: Option<&NSError>,
        ) {
            let exchange = tasks().remove(&task.taskIdentifier());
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
            task: &NSURLSessionDataTask,
            response: &NSURLResponse,
            go_on: &DynBlock<dyn Fn(NSURLSessionResponseDisposition)>,
        ) {
            if let Some(exchange) = exchange_of(task)
                && let Some(response) = response.downcast_ref::<NSHTTPURLResponse>()
            {
                exchange.has_head(head_of(response));
            }
            go_on.call((NSURLSessionResponseDisposition::Allow,));
        }
        #[unsafe(method(URLSession:dataTask:didReceiveData:))]
        fn has(&self, _session: &NSURLSession, task: &NSURLSessionDataTask, data: &NSData) {
            if let Some(exchange) = exchange_of(task) {
                exchange.has(&data.to_vec());
                hold(&exchange);
            }
        }
    }
);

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

fn session() -> &'static NSURLSession {
    static SESSION: OnceLock<Retained<NSURLSession>> = OnceLock::new();
    SESSION.get_or_init(|| {
        let settings = NSURLSessionConfiguration::ephemeralSessionConfiguration();
        settings.setHTTPCookieStorage(None);
        settings.setHTTPShouldSetCookies(false);
        settings.setURLCredentialStorage(None);
        settings.setURLCache(None);
        settings.setRequestCachePolicy(NSURLRequestCachePolicy::ReloadIgnoringLocalCacheData);
        settings.setTimeoutIntervalForRequest(WEEK);
        settings.setHTTPMaximumConnectionsPerHost(CONNECTIONS);
        // SAFETY: `init` of an NSObject takes nothing and gives the object.
        let delegate: Retained<Delegate> = unsafe { msg_send![Delegate::alloc(), init] };
        // By itself it would be one thread for all tasks, and one page that does not read would hold them all up
        let queue = NSOperationQueue::new();
        queue.setMaxConcurrentOperationCount(THREADS);
        // SAFETY: the delegate can be told of several tasks at once: what it has is behind locks.
        unsafe {
            NSURLSession::sessionWithConfiguration_delegate_delegateQueue(
                &settings,
                Some(ProtocolObject::from_ref(&*delegate)),
                Some(&queue),
            )
        }
    })
}

/// Holds the server up while the page has enough, and ends the task when it wants no more.
struct Watch {
    exchange: Arc<Exchange>,
    task: Retained<NSURLSessionDataTask>,
    is_held: Mutex<bool>,
}
impl Wake for Watch {
    fn wake(self: Arc<Self>) {
        let mut is_held = self.is_held.lock().unwrap_or_else(PoisonError::into_inner);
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
    let task = match task_of(outgoing, &exchange) {
        Ok(task) => task,
        Err(why) => return exchange.end(Err(why)),
    };
    tasks().insert(task.taskIdentifier(), exchange.clone());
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
            request.setHTTPBodyStream(Some(&*stream_from(exchange.clone())?));
        }
    }
    Ok(session().dataTaskWithRequest(&request))
}

/// It takes what is to be sent from a stream. This one ends where another one is written to.
fn stream_from(exchange: Arc<Exchange>) -> Result<Retained<NSInputStream>, String> {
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
        while exchange.is_over() && is_there(&exchange) {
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
            match usize::try_from(written) {
                Ok(written) if written > 0 => left = &left[written..],
                _ => return false,
            }
        }
        true
    }
}
