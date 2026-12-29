//! `windns.h` (Windows 10 and later). Windows itself listens, so that its firewall has nothing to ask the person.
use super::{ANSWER, Device, without_dot};
use crate::names::ServiceType;
use std::collections::{BTreeMap, HashMap};
use std::ffi::c_void;
use std::io::{Error, Result};
use std::net::{IpAddr, ToSocketAddrs};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};
use windows::Win32::Foundation::DNS_REQUEST_PENDING;
use windows::Win32::NetworkManagement::Dns::{
    DNS_QUERY_REQUEST_VERSION1, DNS_RECORDW, DNS_SERVICE_BROWSE_REQUEST,
    DNS_SERVICE_BROWSE_REQUEST_0, DNS_SERVICE_CANCEL, DNS_SERVICE_INSTANCE,
    DNS_SERVICE_RESOLVE_REQUEST, DNS_TYPE_PTR, DnsFree, DnsFreeRecordList, DnsServiceBrowse,
    DnsServiceBrowseCancel, DnsServiceFreeInstance, DnsServiceResolve, DnsServiceResolveCancel,
};
use windows::core::{HSTRING, PCWSTR, PWSTR};

/// All of the name, with the service, as Windows wants it back.
pub type Way = String;

enum Said {
    Heard(Vec<String>),
    Is(Option<Device>),
}
/// Who waits, by a number. Windows may still say something after it was told to stop, and then nobody has that number any more.
static WAITING: Mutex<Option<HashMap<usize, Sender<Said>>>> = Mutex::new(None);
fn waiting() -> MutexGuard<'static, Option<HashMap<usize, Sender<Said>>>> {
    WAITING.lock().unwrap_or_else(PoisonError::into_inner)
}
struct Waiter {
    number: usize,
    said: Receiver<Said>,
}
impl Waiter {
    fn new() -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(1);
        let number = NEXT.fetch_add(1, Ordering::Relaxed);
        let (give, said) = channel();
        waiting().get_or_insert_default().insert(number, give);
        Self { number, said }
    }
    /// Only a number, and no place in memory.
    fn context(&self) -> *mut c_void {
        std::ptr::without_provenance_mut(self.number)
    }
}
impl Drop for Waiter {
    fn drop(&mut self) {
        if let Some(all) = waiting().as_mut() {
            all.remove(&self.number);
        }
    }
}
fn tell(context: *const c_void, said: Said) {
    if let Some(waiter) = waiting().as_ref().and_then(|all| all.get(&context.addr())) {
        let _ = waiter.send(said);
    }
}
/// SAFETY: `text` ends with a zero, or is null.
unsafe fn text(text: PWSTR) -> String {
    if text.is_null() {
        return String::new();
    }
    // SAFETY: as above
    String::from_utf16_lossy(unsafe { text.as_wide() })
}

unsafe extern "system" fn on_browse(
    status: u32,
    context: *const c_void,
    records: *const DNS_RECORDW,
) {
    let mut names = vec![];
    let mut at = records;
    eprintln!("browse: status {status}, records {}", !records.is_null());
    // SAFETY: the records are a list that Windows gives away with this
    while let Some(record) = unsafe { at.as_ref() } {
        eprintln!(
            "  type {} ttl {} name {}",
            record.wType,
            record.dwTtl,
            unsafe { text(PWSTR(record.pName.0)) }
        );
        if record.wType == DNS_TYPE_PTR.0 {
            eprintln!("  is {:?}", unsafe { text(record.Data.PTR.pNameHost) });
        }
        // One that says it goes lasts no longer
        if record.wType == DNS_TYPE_PTR.0 && record.dwTtl > 0 {
            // SAFETY: a record of this kind has a name
            names.push(unsafe { text(record.Data.PTR.pNameHost) });
        }
        at = record.pNext;
    }
    if !records.is_null() {
        // SAFETY: nothing looks at them after this
        unsafe { DnsFree(Some(records.cast()), DnsFreeRecordList) };
    }
    tell(context, Said::Heard(names));
}
/// `居間\.1._ipp._tcp.local` is called `居間.1`.
fn name_in(way: &str, service: &str) -> Option<String> {
    let end = way.len().checked_sub(service.len() + ".local".len() + 1)?;
    let (name, rest) = way.split_at_checked(end)?;
    let rest = rest.strip_prefix('.')?;
    let is_of = rest.eq_ignore_ascii_case(&format!("{service}.local"));
    is_of.then(|| {
        let mut letters = name.chars();
        let mut plain = String::new();
        while let Some(letter) = letters.next() {
            plain.extend(if letter == '\\' {
                letters.next()
            } else {
                Some(letter)
            });
        }
        plain
    })
}
pub fn browse(service: &ServiceType, wait: Duration) -> Result<Vec<(String, Way)>> {
    let waiter = Waiter::new();
    let query = HSTRING::from(format!("{}.local", service.as_ref()));
    let request = DNS_SERVICE_BROWSE_REQUEST {
        Version: DNS_QUERY_REQUEST_VERSION1.0,
        InterfaceIndex: 0,
        QueryName: PCWSTR(query.as_ptr()),
        Anonymous: DNS_SERVICE_BROWSE_REQUEST_0 {
            pBrowseCallback: Some(on_browse),
        },
        pQueryContext: waiter.context(),
    };
    let mut cancel = DNS_SERVICE_CANCEL::default();
    // SAFETY: all of it lives until it is cancelled
    let code = unsafe { DnsServiceBrowse(&raw const request, &raw mut cancel) };
    if code != DNS_REQUEST_PENDING {
        return Err(Error::from_raw_os_error(code));
    }
    let end = Instant::now() + wait;
    let mut found: Vec<(String, Way)> = vec![];
    while let Ok(said) = waiter
        .said
        .recv_timeout(end.saturating_duration_since(Instant::now()))
    {
        let Said::Heard(ways) = said else { continue };
        for way in ways {
            let Some(name) = name_in(&way, service.as_ref()) else {
                continue;
            };
            // Windows says it again each time that it asks
            if !found.iter().any(|(known, _)| *known == name) {
                found.push((name, way));
            }
        }
    }
    // SAFETY: it was begun above
    unsafe { DnsServiceBrowseCancel(&raw const cancel) };
    Ok(found)
}

unsafe extern "system" fn on_resolve(
    status: u32,
    context: *const c_void,
    instance: *const DNS_SERVICE_INSTANCE,
) {
    eprintln!("resolve: status {status}, instance {}", !instance.is_null());
    // SAFETY: Windows gives it away with this, or gives nothing
    let device = unsafe { instance.as_ref() }.and_then(|one| unsafe { read(one) });
    if !instance.is_null() {
        // SAFETY: nothing looks at it after this
        unsafe { DnsServiceFreeInstance(instance) };
    }
    tell(context, Said::Is(device));
}
/// SAFETY: it is one that Windows made.
unsafe fn read(one: &DNS_SERVICE_INSTANCE) -> Option<Device> {
    // SAFETY: as above. An address lies there as it is sent
    let (host, older, newer) = unsafe {
        (
            text(one.pszHostName),
            one.ip4Address.as_ref(),
            one.ip6Address.as_ref(),
        )
    };
    let address = match (older, newer) {
        (Some(older), _) => IpAddr::from(older.to_ne_bytes()),
        // SAFETY: every 16 bytes are one
        (None, Some(newer)) => IpAddr::from(unsafe { newer.IP6Byte }),
        // An address that Windows did not get with it
        (None, None) => (host.as_str(), one.wPort)
            .to_socket_addrs()
            .ok()?
            .next()?
            .ip(),
    };
    let mut details = BTreeMap::new();
    if !one.keys.is_null() && !one.values.is_null() {
        for at in 0..one.dwPropertyCount as usize {
            // SAFETY: there are as many of both
            let (name, value) = unsafe { (text(*one.keys.add(at)), text(*one.values.add(at))) };
            if !name.is_empty() {
                details.entry(name).or_insert(value);
            }
        }
    }
    Some(Device {
        name: String::new(),
        host: without_dot(&host),
        address,
        port: one.wPort,
        details,
    })
}
pub fn resolve(_: &ServiceType, name: &str, way: Way) -> Option<Device> {
    let waiter = Waiter::new();
    let query = HSTRING::from(way);
    let request = DNS_SERVICE_RESOLVE_REQUEST {
        Version: DNS_QUERY_REQUEST_VERSION1.0,
        InterfaceIndex: 0,
        QueryName: PWSTR(query.as_ptr().cast_mut()),
        pResolveCompletionCallback: Some(on_resolve),
        pQueryContext: waiter.context(),
    };
    let mut cancel = DNS_SERVICE_CANCEL::default();
    // SAFETY: all of it lives until it has answered or is cancelled
    if unsafe { DnsServiceResolve(&raw const request, &raw mut cancel) } != DNS_REQUEST_PENDING {
        return None;
    }
    let Ok(Said::Is(device)) = waiter.said.recv_timeout(ANSWER) else {
        // SAFETY: it was begun above, and has not answered
        unsafe { DnsServiceResolveCancel(&raw const cancel) };
        return None;
    };
    device.map(|device| Device {
        name: name.to_owned(),
        ..device
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_is_without_its_service() {
        let name = |way| name_in(way, "_ipp._tcp");
        assert_eq!(name("居間._ipp._tcp.local").as_deref(), Some("居間"));
        assert_eq!(name(r"a\.b\\c._ipp._tcp.local").as_deref(), Some(r"a.b\c"));
        assert_eq!(name("a._http._tcp.local"), None);
        assert_eq!(name("い"), None);
    }
}
