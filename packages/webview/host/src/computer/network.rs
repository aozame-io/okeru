//! Devices on the same network that say of themselves that they are there (DNS-SD over mDNS, also called Bonjour), such as printers.
//! Each system listens for them already, and is asked for what it has heard. Nothing here knocks at addresses to see who answers.

#[cfg(target_os = "linux")]
#[path = "network/linux.rs"]
mod system;
#[cfg(target_os = "macos")]
#[path = "network/macos.rs"]
mod system;
#[cfg(windows)]
#[path = "network/windows.rs"]
mod system;

use std::collections::BTreeMap;
use std::io::Result;
use std::net::IpAddr;
use std::time::Duration;
use std::{result, thread};

use serde::{Deserialize, Serialize};

use crate::names::ServiceType;

/// How long to listen, in milliseconds.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(try_from = "u64")]
pub struct Wait(Duration);

impl TryFrom<u64> for Wait {
    type Error = &'static str;

    fn try_from(wait: u64) -> result::Result<Self, Self::Error> {
        (100..=30_000)
            .contains(&wait)
            .then(|| Self(Duration::from_millis(wait)))
            .ok_or("it can wait from 100 to 30000 milliseconds")
    }
}

#[derive(Debug, Deserialize)]
pub struct Search {
    pub service: ServiceType,
    pub wait: Wait,
}

#[derive(Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct Device {
    pub name: String,
    pub host: String,
    pub address: IpAddr,
    pub port: u16,
    pub details: BTreeMap<String, String>,
}

/// One that was heard of, by its name, and by which ways it can be asked where it is.
#[derive(Debug, PartialEq)]
struct Heard<Way> {
    name: String,
    ways: Vec<Way>,
}

/// Anybody on the network can say that they are there, and as often as they like.
const MOST: usize = 200;
/// How long one may take to say where it is.
const ANSWER: Duration = Duration::from_secs(2);

/// A device is heard of once for each network that it is on.
fn gather<Way>(all: impl IntoIterator<Item = (String, Way)>) -> Vec<Heard<Way>> {
    let mut found: Vec<Heard<Way>> = vec![];
    for (name, way) in all {
        if let Some(known) = found.iter_mut().find(|one| one.name == name) {
            known.ways.push(way);
        } else if found.len() < MOST {
            found.push(Heard {
                name,
                ways: vec![way],
            });
        }
    }
    found
}

/// Takes as long as the search says, and a little more to ask each of them.
pub fn find(search: &Search) -> Result<Vec<Device>> {
    let service = &search.service;
    let heard = gather(system::browse(service, search.wait.0)?);
    let mut found: Vec<Device> = thread::scope(|scope| {
        let asked: Vec<_> = heard
            .into_iter()
            .map(|one| {
                scope.spawn(move || {
                    let mut ways = one.ways.into_iter();
                    ways.find_map(|way| system::resolve(service, &one.name, way))
                })
            })
            .collect();
        // One that has just gone says nothing
        asked
            .into_iter()
            .filter_map(|one| one.join().ok().flatten())
            .collect()
    });
    found.sort_by(|one, other| one.name.cmp(&other.name));
    Ok(found)
}

/// `rp=ipp/print`, as each of them says it. One without a value is only there.
fn details<'a>(parts: impl IntoIterator<Item = &'a [u8]>) -> BTreeMap<String, String> {
    let mut all = BTreeMap::new();
    for part in parts {
        let part = String::from_utf8_lossy(part);
        let (name, value) = part.split_once('=').unwrap_or((&part, ""));
        // The first one counts (RFC 6763, 6.4)
        if !name.is_empty() && !all.contains_key(name) {
            all.insert(name.to_owned(), value.to_owned());
        }
    }
    all
}

fn without_dot(host: &str) -> String {
    host.strip_suffix('.').unwrap_or(host).to_owned()
}

#[cfg(test)]
mod tests;
