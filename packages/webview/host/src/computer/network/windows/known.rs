//! What was heard of the devices so far.
use std::collections::{BTreeMap, HashMap};
use std::net::IpAddr;

use super::Way;
use crate::computer::network::{Device, MOST, without_dot};

/// One thing that a device says, and of what.
#[derive(Debug, PartialEq)]
pub(super) enum Record {
    Is(String),
    At(String, (String, u16)),
    Says(String, BTreeMap<String, String>),
    Lies(String, IpAddr),
}

/// What has been said so far. A name is the same in large and small letters.
#[derive(Default)]
pub(super) struct Known {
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
    pub(super) fn hear(&mut self, record: Record, service: &str) {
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

    pub(super) fn device(&self, name: &str, way: &str) -> Option<Device> {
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

    pub(super) fn all(self) -> Vec<(String, Way)> {
        let ways = self.ways.iter().map(|(name, way)| {
            let known = self.device(name, way);
            let all = way.clone();
            (name.clone(), Way { all, known })
        });
        ways.collect()
    }
}

/// `居間\.1._ipp._tcp.local` is called `居間.1`.
pub(super) fn name_in(way: &str, service: &str) -> Option<String> {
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
