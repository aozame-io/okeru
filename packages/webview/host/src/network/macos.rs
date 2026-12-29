//! `dns_sd.h`, which every Mac has. The Mac asks the person the first time, with the text of `NSLocalNetworkUsageDescription`, and
//! refuses until there is an answer (Apple TN3179).
use super::{ANSWER, Device, details, without_dot};
use crate::names::ServiceType;
use std::cell::RefCell;
use std::ffi::{CStr, CString, c_char, c_void};
use std::io::{Error, ErrorKind, Result};
use std::net::IpAddr;
use std::ptr::null_mut;
use std::time::{Duration, Instant};

type Service = *mut c_void;
type Context = *mut c_void;
type OnBrowse = unsafe extern "C" fn(
    Service,
    u32,
    u32,
    i32,
    *const c_char,
    *const c_char,
    *const c_char,
    Context,
);
type OnResolve = unsafe extern "C" fn(
    Service,
    u32,
    u32,
    i32,
    *const c_char,
    *const c_char,
    u16,
    u16,
    *const u8,
    Context,
);
type OnAddress =
    unsafe extern "C" fn(Service, u32, u32, i32, *const c_char, *const u8, u32, Context);
unsafe extern "C" {
    fn DNSServiceBrowse(
        service: *mut Service,
        flags: u32,
        network: u32,
        kind: *const c_char,
        domain: *const c_char,
        then: OnBrowse,
        context: Context,
    ) -> i32;
    fn DNSServiceResolve(
        service: *mut Service,
        flags: u32,
        network: u32,
        name: *const c_char,
        kind: *const c_char,
        domain: *const c_char,
        then: OnResolve,
        context: Context,
    ) -> i32;
    fn DNSServiceGetAddrInfo(
        service: *mut Service,
        flags: u32,
        network: u32,
        protocol: u32,
        host: *const c_char,
        then: OnAddress,
        context: Context,
    ) -> i32;
    fn DNSServiceRefSockFD(service: Service) -> i32;
    fn DNSServiceProcessResult(service: Service) -> i32;
    fn DNSServiceRefDeallocate(service: Service);
}
const ADD: u32 = 2;
const IPV4: u32 = 1;
const IPV6: u32 = 2;
/// The person has said no, or has not answered yet.
const POLICY_DENIED: i32 = -65570;
const LOCAL: &CStr = c"local.";

/// The number of the network that it was heard on.
pub type Way = u32;

fn failed(code: i32) -> Error {
    if code == POLICY_DENIED {
        Error::new(
            ErrorKind::PermissionDenied,
            "the person has not allowed the app to look for devices on the local network",
        )
    } else {
        Error::other(format!("the Mac cannot look for devices: {code}"))
    }
}

/// A question that the Mac goes on answering. What it says comes only while this waits for it, on the same thread.
struct Question(Service);
impl Question {
    fn new(ask: impl FnOnce(*mut Service) -> i32) -> std::result::Result<Self, i32> {
        let mut service = null_mut();
        match ask(&raw mut service) {
            0 => Ok(Self(service)),
            code => Err(code),
        }
    }
    fn wait(&self, longest: Duration, is_done: impl Fn() -> bool) {
        let end = Instant::now() + longest;
        // SAFETY: the service lives as long as this
        let file = unsafe { DNSServiceRefSockFD(self.0) };
        while !is_done() {
            let left = end.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return;
            }
            let mut wanted = libc::pollfd {
                fd: file,
                events: libc::POLLIN,
                revents: 0,
            };
            let left = i32::try_from(left.as_millis()).unwrap_or(i32::MAX).max(1);
            // SAFETY: there is one of them
            let ready = unsafe { libc::poll(&raw mut wanted, 1, left) };
            // SAFETY: as above, and there is something to read, so that it does not wait
            if ready > 0 && unsafe { DNSServiceProcessResult(self.0) } != 0 {
                return;
            }
        }
    }
}
impl Drop for Question {
    fn drop(&mut self) {
        // SAFETY: nothing uses it after this
        unsafe { DNSServiceRefDeallocate(self.0) };
    }
}
/// SAFETY: `text` ends with a zero, or is null.
unsafe fn text(text: *const c_char) -> String {
    if text.is_null() {
        return String::new();
    }
    // SAFETY: as above
    unsafe { CStr::from_ptr(text) }
        .to_string_lossy()
        .into_owned()
}

#[derive(Default)]
struct Browsed {
    found: Vec<(String, Way)>,
    error: Option<i32>,
}
unsafe extern "C" fn on_browse(
    _: Service,
    flags: u32,
    network: u32,
    code: i32,
    name: *const c_char,
    _: *const c_char,
    _: *const c_char,
    context: Context,
) {
    // SAFETY: `browse` gave it, and waits
    let browsed = unsafe { &*context.cast::<RefCell<Browsed>>() };
    let mut browsed = browsed.borrow_mut();
    if code != 0 {
        browsed.error = Some(code);
    } else if flags & ADD != 0 {
        // SAFETY: the Mac gives a text
        browsed.found.push((unsafe { text(name) }, network));
    }
}
pub fn browse(service: &ServiceType, wait: Duration) -> Result<Vec<(String, Way)>> {
    let kind = CString::new(service.as_ref())?;
    let browsed = RefCell::new(Browsed::default());
    let context = (&raw const browsed).cast_mut().cast();
    // SAFETY: all of it lives longer than the question
    let question = Question::new(|made| unsafe {
        DNSServiceBrowse(
            made,
            0,
            0,
            kind.as_ptr(),
            LOCAL.as_ptr(),
            on_browse,
            context,
        )
    })
    .map_err(failed)?;
    // To the end also after a no: it goes on by itself when the person says yes in this time
    question.wait(wait, || false);
    drop(question);
    let Browsed { found, error } = browsed.into_inner();
    match error {
        Some(code) if found.is_empty() => Err(failed(code)),
        _ => Ok(found),
    }
}

#[derive(Default)]
struct Resolved {
    host: String,
    port: u16,
    parts: Vec<u8>,
    is_done: bool,
}
unsafe extern "C" fn on_resolve(
    _: Service,
    _: u32,
    _: u32,
    code: i32,
    _: *const c_char,
    host: *const c_char,
    port: u16,
    length: u16,
    parts: *const u8,
    context: Context,
) {
    // SAFETY: `resolve` gave it, and waits
    let resolved = unsafe { &*context.cast::<RefCell<Resolved>>() };
    if code != 0 {
        return;
    }
    let parts = if parts.is_null() {
        vec![]
    } else {
        // SAFETY: the Mac says how long it is
        unsafe { std::slice::from_raw_parts(parts, length.into()) }.to_vec()
    };
    *resolved.borrow_mut() = Resolved {
        // SAFETY: the Mac gives a text
        host: unsafe { text(host) },
        port: u16::from_be(port),
        parts,
        is_done: true,
    };
}
/// Each part has its length before it.
fn parts(mut all: &[u8]) -> Vec<&[u8]> {
    let mut found = vec![];
    while let Some((&length, rest)) = all.split_first() {
        let Some((part, rest)) = rest.split_at_checked(length.into()) else {
            break;
        };
        found.push(part);
        all = rest;
    }
    found
}
unsafe extern "C" fn on_address(
    _: Service,
    _: u32,
    _: u32,
    code: i32,
    _: *const c_char,
    address: *const u8,
    _: u32,
    context: Context,
) {
    if code != 0 || address.is_null() {
        return;
    }
    // SAFETY: `address_of` gave it, and waits
    let found = unsafe { &*context.cast::<RefCell<Option<IpAddr>>>() };
    // SAFETY: a `sockaddr` has its kind in the second byte, and is as long as that kind is
    let read = unsafe {
        match i32::from(*address.add(1)) {
            libc::AF_INET => Some(IpAddr::from(*address.add(4).cast::<[u8; 4]>())),
            libc::AF_INET6 => Some(IpAddr::from(*address.add(8).cast::<[u8; 16]>())),
            _ => None,
        }
    };
    if read.is_some() {
        *found.borrow_mut() = read;
    }
}
fn address_of(host: &CStr, network: Way) -> Option<IpAddr> {
    // An address of the older kind is the one that everything takes
    [IPV4, IPV6].into_iter().find_map(|protocol| {
        let found = RefCell::new(None);
        let context = (&raw const found).cast_mut().cast();
        // SAFETY: all of it lives longer than the question
        let question = Question::new(|made| unsafe {
            DNSServiceGetAddrInfo(
                made,
                0,
                network,
                protocol,
                host.as_ptr(),
                on_address,
                context,
            )
        })
        .ok()?;
        question.wait(ANSWER / 2, || found.borrow().is_some());
        drop(question);
        found.into_inner()
    })
}
pub fn resolve(service: &ServiceType, name: &str, network: Way) -> Option<Device> {
    let kind = CString::new(service.as_ref()).ok()?;
    let own = CString::new(name).ok()?;
    let resolved = RefCell::new(Resolved::default());
    let context = (&raw const resolved).cast_mut().cast();
    // SAFETY: all of it lives longer than the question
    let question = Question::new(|made| unsafe {
        DNSServiceResolve(
            made,
            0,
            network,
            own.as_ptr(),
            kind.as_ptr(),
            LOCAL.as_ptr(),
            on_resolve,
            context,
        )
    })
    .ok()?;
    question.wait(ANSWER, || resolved.borrow().is_done);
    drop(question);
    let resolved = resolved.into_inner();
    if !resolved.is_done {
        return None;
    }
    let address = address_of(&CString::new(resolved.host.as_str()).ok()?, network)?;
    Some(Device {
        name: name.to_owned(),
        host: without_dot(&resolved.host),
        address,
        port: resolved.port,
        details: details(parts(&resolved.parts)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parts_that_are_cut_off_are_left_out() {
        assert_eq!(parts(b"\x03a=1\x01b"), [&b"a=1"[..], b"b"]);
        assert_eq!(parts(b"\x03a=1\x09b"), [&b"a=1"[..]]);
        assert_eq!(parts(b"\x05"), [] as [&[u8]; 0]);
    }

    /// An app has to be allowed first, and nobody does that for the test of the app (tests/devices.ts). This is no app, and may.
    #[test]
    fn it_finds_what_the_mac_says_is_there() {
        let kind = "_okeru-rust._tcp";
        let mut says = std::process::Command::new("dns-sd")
            .args(["-P", "居間.1", kind, "local", "4321", "okeru-rust.local"])
            .args(["192.0.2.7", "model=テスト", "path=/a=b", "Color"])
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let service = ServiceType::try_from(kind.to_owned()).unwrap();
        let found = browse(&service, Duration::from_secs(5));
        let device = found.as_ref().ok().and_then(|found| {
            let mut ways = found.iter().filter(|(name, _)| name == "居間.1");
            ways.find_map(|(name, way)| resolve(&service, name, *way))
        });
        says.kill().unwrap();
        says.wait().unwrap();
        let device = device.unwrap_or_else(|| panic!("it is not there: {found:?}"));
        assert_eq!(device.host, "okeru-rust.local");
        assert_eq!(device.address.to_string(), "192.0.2.7");
        assert_eq!(device.port, 4321);
        assert_eq!(device.details["model"], "テスト");
        assert_eq!(device.details["path"], "/a=b");
        assert_eq!(device.details["Color"], "");
    }
}
