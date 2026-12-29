//! `windns.h` (Windows 10 and later). Windows itself listens, so that its firewall has nothing to ask the person.
use super::{ANSWER, Device, MOST, details, without_dot};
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
    DNS_SERVICE_RESOLVE_REQUEST, DNS_TYPE_A, DNS_TYPE_AAAA, DNS_TYPE_PTR, DNS_TYPE_SRV,
    DNS_TYPE_TEXT, DnsFree, DnsFreeRecordList, DnsServiceBrowse, DnsServiceBrowseCancel,
    DnsServiceFreeInstance, DnsServiceResolve, DnsServiceResolveCancel,
};
use windows::core::{HSTRING, PCWSTR, PWSTR};

/// All of the name, with the service, as Windows wants it back, and where it is when the device said so along with it. Mostly it does
/// (RFC 6763, 12.1), and some versions of Windows do not answer when they are asked for it again.
pub struct Way {
    all: String,
    known: Option<Device>,
}

/// One thing that a device says, and of what.
#[derive(Debug, PartialEq)]
enum Record {
    Is(String),
    At(String, (String, u16)),
    Says(String, BTreeMap<String, String>),
    Lies(String, IpAddr),
}
enum Said {
    Heard(Vec<Record>),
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

/// SAFETY: it is one that Windows made.
unsafe fn heard(record: &DNS_RECORDW) -> Option<Record> {
    let kind = record.wType;
    // SAFETY: what a record has goes by its kind. An address lies there as it is sent
    unsafe {
        let of = text(PWSTR(record.pName.0));
        let data = &record.Data;
        if kind == DNS_TYPE_PTR.0 {
            Some(Record::Is(text(data.PTR.pNameHost)))
        } else if kind == DNS_TYPE_SRV.0 {
            Some(Record::At(of, (text(data.SRV.pNameTarget), data.SRV.wPort)))
        } else if kind == DNS_TYPE_TEXT.0 {
            let first = (&raw const data.TXT.pStringArray).cast::<PWSTR>();
            let parts: Vec<String> = (0..data.TXT.dwStringCount as usize)
                .map(|at| text(first.add(at).read()))
                .collect();
            Some(Record::Says(
                of,
                details(parts.iter().map(String::as_bytes)),
            ))
        } else if kind == DNS_TYPE_A.0 {
            let address = IpAddr::from(data.A.IpAddress.to_ne_bytes());
            Some(Record::Lies(of, address))
        } else if kind == DNS_TYPE_AAAA.0 {
            Some(Record::Lies(of, IpAddr::from(data.AAAA.Ip6Address.IP6Byte)))
        } else {
            None
        }
    }
}
unsafe extern "system" fn on_browse(_: u32, context: *const c_void, records: *const DNS_RECORDW) {
    let mut all = vec![];
    let mut at = records;
    // SAFETY: the records are a list that Windows gives away with this
    while let Some(record) = unsafe { at.as_ref() } {
        // One that says it goes lasts no longer
        if record.dwTtl > 0 {
            // SAFETY: as above
            all.extend(unsafe { heard(record) });
        }
        at = record.pNext;
    }
    if !records.is_null() {
        // SAFETY: nothing looks at them after this
        unsafe { DnsFree(Some(records.cast()), DnsFreeRecordList) };
    }
    tell(context, Said::Heard(all));
}
/// What has been said so far. A name is the same in large and small letters.
#[derive(Default)]
struct Known {
    ways: Vec<(String, String)>,
    at: HashMap<String, (String, u16)>,
    says: HashMap<String, BTreeMap<String, String>>,
    lies: HashMap<String, IpAddr>,
}
fn put<T>(all: &mut HashMap<String, T>, of: &str, what: T) {
    let of = of.to_lowercase();
    // Anybody can say as much as they like
    if all.len() < MOST || all.contains_key(&of) {
        all.insert(of, what);
    }
}
impl Known {
    fn hear(&mut self, record: Record, service: &str) {
        match record {
            Record::Is(way) => {
                // Windows says it again each time that it asks
                if let Some(name) = name_in(&way, service)
                    && self.ways.len() < MOST
                    && !self.ways.iter().any(|(known, _)| *known == name)
                {
                    self.ways.push((name, way));
                }
            }
            Record::At(way, at) => put(&mut self.at, &way, at),
            Record::Says(way, details) => put(&mut self.says, &way, details),
            Record::Lies(host, address) => {
                // The older kind of address is the one that a page can use everywhere
                let older = self.lies.get(&host.to_lowercase());
                if address.is_ipv4() || older.is_none_or(IpAddr::is_ipv6) {
                    put(&mut self.lies, &host, address);
                }
            }
        }
    }
    fn device(&self, name: &str, way: &str) -> Option<Device> {
        let way = way.to_lowercase();
        let (host, port) = self.at.get(&way)?;
        Some(Device {
            name: name.to_owned(),
            host: without_dot(host),
            address: *self.lies.get(&host.to_lowercase())?,
            port: *port,
            // Every device has to say these, even when there are none
            details: self.says.get(&way)?.clone(),
        })
    }
    fn all(self) -> Vec<(String, Way)> {
        let ways = self.ways.iter().map(|(name, way)| {
            let known = self.device(name, way);
            let all = way.clone();
            (name.clone(), Way { all, known })
        });
        ways.collect()
    }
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
    let mut known = Known::default();
    while let Ok(said) = waiter
        .said
        .recv_timeout(end.saturating_duration_since(Instant::now()))
    {
        if let Said::Heard(records) = said {
            for record in records {
                known.hear(record, service.as_ref());
            }
        }
    }
    // SAFETY: it was begun above
    unsafe { DnsServiceBrowseCancel(&raw const cancel) };
    Ok(known.all())
}

unsafe extern "system" fn on_resolve(
    _: u32,
    context: *const c_void,
    instance: *const DNS_SERVICE_INSTANCE,
) {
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
    let slow = std::env::var("ASK").is_ok();
    if way.known.is_some() && !slow {
        return way.known;
    }
    let waiter = Waiter::new();
    let query = HSTRING::from(way.all);
    let request = DNS_SERVICE_RESOLVE_REQUEST {
        Version: DNS_QUERY_REQUEST_VERSION1.0,
        InterfaceIndex: std::env::var("ASK")
            .ok()
            .and_then(|at| at.parse().ok())
            .unwrap_or(0),
        QueryName: PWSTR(query.as_ptr().cast_mut()),
        pResolveCompletionCallback: Some(on_resolve),
        pQueryContext: waiter.context(),
    };
    let began = Instant::now();
    let mut cancel = DNS_SERVICE_CANCEL::default();
    // SAFETY: all of it lives until it has answered or is cancelled
    if unsafe { DnsServiceResolve(&raw const request, &raw mut cancel) } != DNS_REQUEST_PENDING {
        return None;
    }
    let Ok(Said::Is(device)) = waiter
        .said
        .recv_timeout(if slow { ANSWER * 10 } else { ANSWER })
    else {
        // SAFETY: it was begun above, and has not answered
        unsafe { DnsServiceResolveCancel(&raw const cancel) };
        return None;
    };
    eprintln!(
        "{name} answered after {:?}: {}",
        began.elapsed(),
        device.is_some()
    );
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

    #[test]
    fn a_device_is_known_once_all_of_it_was_said() {
        let way = "居間._ipp._tcp.local";
        let mut known = Known::default();
        let mut hear = |record| {
            known.hear(record, "_ipp._tcp");
            known.device("居間", way)
        };
        let lies = |address: &str| Record::Lies("Printer.local".into(), address.parse().unwrap());
        assert_eq!(hear(Record::Is(way.into())), None);
        assert_eq!(hear(Record::Is(way.into())), None);
        let at = ("printer.local".into(), 631);
        assert_eq!(hear(Record::At(way.to_uppercase(), at)), None);
        assert_eq!(hear(Record::Says(way.into(), BTreeMap::new())), None);
        assert!(hear(lies("fe80::1")).is_some());
        assert!(hear(lies("192.168.1.20")).is_some());
        let device = hear(lies("fe80::1")).unwrap();
        assert_eq!(device.address.to_string(), "192.168.1.20");
        assert_eq!((device.host.as_str(), device.port), ("printer.local", 631));
        assert_eq!(known.all().len(), 1);
    }
}
