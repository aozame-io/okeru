//! Whether an address leads to this computer or to its network.
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, ToSocketAddrs as _};

use url::Host;

use super::WebAddress;

/// Asks the system where a name leads to, which may take some seconds.
pub type Look = fn(&str) -> Vec<IpAddr>;

pub fn look_up(name: &str) -> Vec<IpAddr> {
    let found = (name, 0).to_socket_addrs();
    found.map_or_else(|_| vec![], |all| all.map(|one| one.ip()).collect())
}

/// A name can lead to both, and then the system takes whichever answers.
pub(super) struct Leads {
    pub(super) home: bool,
    pub(super) out: bool,
}

/// A name that nobody knows is taken for one of the web: where there is a proxy, often only the proxy can look names up.
pub(super) fn leads(address: &WebAddress, look: Look) -> Leads {
    let places = match address.0.host() {
        Some(Host::Domain(name)) if !is_name_at_home(name) => look(name),
        _ if address.is_at_home() => {
            return Leads {
                home: true,
                out: false,
            };
        }
        _ => vec![],
    };
    Leads {
        home: places.iter().any(|ip| !is_public(*ip)),
        out: places.is_empty() || places.iter().any(|ip| is_public(*ip)),
    }
}

/// These never lead out, whatever is said of where they are.
pub(super) fn is_name_at_home(name: &str) -> bool {
    const ENDS: [&str; 5] = [
        ".localhost",
        ".local",
        ".internal",
        ".home.arpa",
        ".localdomain",
    ];
    let name = name.strip_suffix('.').unwrap_or(name);
    !name.contains('.') || ENDS.iter().any(|end| name.ends_with(end))
}

/// Whether anybody on the web can have this address.
/// <https://www.iana.org/assignments/iana-ipv4-special-registry> and <https://www.iana.org/assignments/iana-ipv6-special-registry>
pub(super) fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => is_public_v4(ip),
        IpAddr::V6(ip) => is_public_v6(ip),
    }
}

fn is_public_v4(ip: Ipv4Addr) -> bool {
    let [a, b, c, _] = ip.octets();
    !(matches!(a, 0 | 10 | 127 | 224..)
        || (a == 100 && (64..128).contains(&b))
        || (a == 169 && b == 254)
        || (a == 172 && (16..32).contains(&b))
        || (a == 192 && b == 168)
        || (a == 192 && b == 0 && (c == 0 || c == 2))
        || (a == 198 && (b == 18 || b == 19))
        || (a == 198 && b == 51 && c == 100)
        || (a == 203 && b == 0 && c == 113))
}

fn is_public_v6(ip: Ipv6Addr) -> bool {
    let v4 = |first: u16, last: u16| {
        let ([a, b], [c, d]) = (first.to_be_bytes(), last.to_be_bytes());
        is_public_v4(Ipv4Addr::new(a, b, c, d))
    };
    match ip.segments() {
        // Those of IPv4, behind what translates them
        [0x64, 0xff9b, 0, 0, 0, 0, first, last] | [0x2002, first, last, ..] => v4(first, last),
        // Teredo and others that are no address of a computer, and what is for examples
        [0x2001, 0..0x200 | 0xdb8, ..] | [0x3fff, 0..0x1000, ..] => false,
        // All others that are given out begin like this. `::1`, `fc00::`, `fe80::` and `::ffff:127.0.0.1` do not
        [first, ..] => first & 0xe000 == 0x2000,
    }
}
