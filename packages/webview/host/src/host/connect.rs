//! Where the page may connect to (`connect` in the settings of the app). What it loads and sends by itself is held to that by a policy
//! that comes with each of its files (`policy`). What it asks of the window (`src/page/fetch.ts`) is looked at here for each request, and
//! again wherever an answer leads on to: nothing in the page can go around it.
use serde::Deserialize;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, ToSocketAddrs};
use url::{Host, Url};

/// An address on the web, as every part of this program and of the system is told it: nobody reads the text of the page again.
#[derive(Clone, Debug, Deserialize)]
#[serde(try_from = "String")]
pub struct WebAddress(Url);
impl TryFrom<String> for WebAddress {
    type Error = String;
    fn try_from(text: String) -> Result<Self, String> {
        const MOST: usize = 1_000_000;
        if text.len() > MOST {
            return Err("the address is too long".into());
        }
        let url = Url::parse(&text).map_err(|error| format!("{text}: {error}"))?;
        if !matches!(url.scheme(), "http" | "https") {
            return Err(format!("{text} does not begin with https:// or http://"));
        }
        // As fetch() has it. The systems would send them by themselves
        if !url.username().is_empty() || url.password().is_some() {
            return Err("an address cannot have a name or a password in it".into());
        }
        Ok(Self(url))
    }
}
impl WebAddress {
    pub fn is_secure(&self) -> bool {
        self.0.scheme() == "https"
    }
    /// That of IPv6 stands in brackets.
    pub fn host(&self) -> &str {
        self.0.host_str().unwrap_or_default()
    }
    pub fn port(&self) -> u16 {
        self.0.port_or_known_default().unwrap_or_default()
    }
    /// What the server is asked for.
    #[cfg(windows)]
    pub fn path(&self) -> &str {
        &self.0[url::Position::BeforePath..url::Position::AfterQuery]
    }
    /// Without what is only for the page.
    #[cfg(not(windows))]
    pub fn whole(&self) -> &str {
        &self.0[..url::Position::AfterQuery]
    }
    /// Whether it is of this computer or of the network around it, as far as the address itself says.
    pub fn is_at_home(&self) -> bool {
        match self.0.host() {
            Some(Host::Ipv4(ip)) => !is_public(ip.into()),
            Some(Host::Ipv6(ip)) => !is_public(ip.into()),
            Some(Host::Domain(name)) => is_name_at_home(name),
            None => true,
        }
    }
    /// For whoever makes the app. It has none of what may be secret in the rest.
    pub fn origin(&self) -> String {
        self.0.origin().ascii_serialization()
    }
}

/// `https://api.example.com`, `https://*.example.com`, `https://*`, `local` or `all`. `src/model/names.ts` has the same rule.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq)]
#[serde(try_from = "String")]
pub enum Rule {
    /// The page is as in a browser. The window still keeps away from what is `Local`.
    All,
    /// This computer, and the others on the network at home or at work.
    Local,
    Web {
        is_secure: bool,
        host: Hosts,
        /// None for any.
        port: Option<u16>,
    },
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Hosts {
    /// All that are not `Local`.
    Any,
    /// Those that end like this, with the dot in front.
    Under(String),
    Named(String),
}
impl TryFrom<String> for Rule {
    type Error = String;
    fn try_from(text: String) -> Result<Self, String> {
        if text == "local" {
            return Ok(Self::Local);
        }
        if text == "all" {
            return Ok(Self::All);
        }
        let wrong = || format!("{text} is no address such as https://api.example.com");
        let (scheme, rest) = text.split_once("://").ok_or_else(wrong)?;
        let is_secure = match scheme {
            "https" => true,
            "http" => false,
            _ => return Err(wrong()),
        };
        let (rest, is_any_port) = match rest.strip_suffix(":*") {
            Some(rest) => (rest, true),
            None => (rest, false),
        };
        let (is_wide, name) = match rest.strip_prefix('*') {
            None => (false, rest),
            Some(after) if after.starts_with('.') => (true, &after[1..]),
            // Only a name to read the port of
            Some(after) if after.is_empty() || after.starts_with(':') => {
                let port = port_of(&format!("{scheme}://a.example{after}")).ok_or_else(wrong)?;
                return Ok(Self::Web {
                    is_secure,
                    host: Hosts::Any,
                    port: (!is_any_port).then_some(port.1),
                });
            }
            Some(_) => return Err(wrong()),
        };
        let (host, port) = port_of(&format!("{scheme}://{name}")).ok_or_else(wrong)?;
        let host = match (is_wide, host) {
            (false, host) => Hosts::Named(host.to_string()),
            // One word would be all that ends in .com
            (true, Host::Domain(name)) if name.contains('.') => Hosts::Under(format!(".{name}")),
            (true, _) => return Err(wrong()),
        };
        Ok(Self::Web {
            is_secure,
            host,
            port: (!is_any_port).then_some(port),
        })
    }
}
/// Nothing where there is more than a host and a port.
fn port_of(address: &str) -> Option<(Host<String>, u16)> {
    let url = Url::parse(address).ok()?;
    let is_only = url.path() == "/"
        && !address.ends_with(['/', ':'])
        && !address.contains(['?', '#', '@', '\\', '*', ' '])
        && !address.chars().any(char::is_control);
    let host = url.host()?.to_owned();
    is_only.then_some((host, url.port_or_known_default()?))
}
impl Rule {
    fn fits(&self, address: &WebAddress) -> bool {
        if *self == Self::All {
            // Without it, a name could lead home (`may`)
            return address.is_secure();
        }
        let Self::Web {
            is_secure,
            host,
            port,
        } = self
        else {
            return false;
        };
        let name = address.host();
        *is_secure == address.is_secure()
            && port.is_none_or(|port| port == address.port())
            && match host {
                Hosts::Any => true,
                Hosts::Under(end) => name.len() > end.len() && name.ends_with(end.as_str()),
                Hosts::Named(named) => name == named,
            }
    }
}

/// What the rules are for the page itself, as a web server says it: `Content-Security-Policy`. Nothing for a page that may go anywhere. All
/// that the app has of its own stays as it is without a policy, also script that is written into the page.
///
/// A policy knows only names. So `Local` is there what always leads home, and a `*` also stands for a name that leads there: a browser lets
/// any page go so far, and keeps the answer from it.
pub fn policy(rules: &[Rule], is_being_made: bool) -> Option<String> {
    use std::fmt::Write;
    if rules.contains(&Rule::All) {
        return None;
    }
    let own = crate::window::WRITTEN.trim_end_matches('/');
    let mut policy = format!("default-src 'self' {own} 'unsafe-inline' 'unsafe-eval' data: blob:");
    let home = is_being_made || rules.contains(&Rule::Local);
    for name in ["localhost", "127.0.0.1", "*.localhost", "*.local"] {
        for scheme in ["http", "https", "ws", "wss"].iter().filter(|_| home) {
            let _ = write!(policy, " {scheme}://{name}:*");
        }
    }
    for rule in rules {
        let Rule::Web {
            is_secure,
            host,
            port,
        } = rule
        else {
            continue;
        };
        let host = match host {
            Hosts::Any => "*".to_owned(),
            Hosts::Under(end) => format!("*{end}"),
            Hosts::Named(name) => name.clone(),
        };
        let port = port.map_or_else(|| ":*".to_owned(), |port| format!(":{port}"));
        let schemes = if *is_secure {
            ["https", "wss"]
        } else {
            ["http", "ws"]
        };
        for scheme in schemes {
            let _ = write!(policy, " {scheme}://{host}{port}");
        }
    }
    Some(policy)
}

/// Whether it is a site that the maker of the app has written down.
pub fn is_listed(rules: &[Rule], address: &str) -> bool {
    WebAddress::try_from(address.to_owned())
        .is_ok_and(|address| rules.iter().any(|rule| rule.fits(&address)))
}

/// Asks the system where a name leads to, which may take some seconds.
pub type Look = fn(&str) -> Vec<IpAddr>;
pub fn look_up(name: &str) -> Vec<IpAddr> {
    let found = (name, 0).to_socket_addrs();
    found.map_or_else(|_| vec![], |all| all.map(|one| one.ip()).collect())
}

/// Whether the page may fetch from there. A whole name that the maker has written is trusted wherever it leads to. All that a `*` stands
/// for may not lead to this computer or to the network around it, unless `local` was written, too: whoever has a name can say where it
/// leads to.
///
/// The system looks the name up again when it connects, and may be told another place then. With `https://` nothing comes of it: what is
/// there has no certificate for that name. `http://*` has no such guard, so it is only there together with `local`. What is left is that
/// with `http://*.example.com` somebody who has a name under that one could lead the page home, and that with `local` alone somebody
/// could lead it out to where a browser lets any page send something, too.
pub fn may(rules: &[Rule], address: &WebAddress, look: Look) -> bool {
    let mut fitting = rules.iter().filter(|rule| rule.fits(address));
    let is_named = |rule: &Rule| {
        matches!(
            rule,
            Rule::Web {
                host: Hosts::Named(_),
                ..
            }
        )
    };
    let is_any = |rule: &Rule| {
        matches!(
            rule,
            Rule::All
                | Rule::Web {
                    host: Hosts::Any,
                    ..
                }
        )
    };
    if fitting.clone().any(is_named) {
        return true;
    }
    let has_local = rules.contains(&Rule::Local);
    let has_wide = fitting.any(|rule| !is_any(rule) || address.is_secure() || has_local);
    if !has_local && !has_wide {
        return false;
    }
    let Leads { home, out } = leads(address, look);
    (has_local || !home) && (has_wide || !out)
}
/// A name can lead to both, and then the system takes whichever answers.
struct Leads {
    home: bool,
    out: bool,
}
/// A name that nobody knows is taken for one of the web: where there is a proxy, often only the proxy can look names up.
fn leads(address: &WebAddress, look: Look) -> Leads {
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
fn is_name_at_home(name: &str) -> bool {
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
fn is_public(ip: IpAddr) -> bool {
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
    let all = ip.octets();
    let v4 = |at: usize| {
        is_public_v4(Ipv4Addr::new(
            all[at],
            all[at + 1],
            all[at + 2],
            all[at + 3],
        ))
    };
    match ip.segments() {
        // Those of IPv4, behind what translates them
        [0x64, 0xff9b, 0, 0, 0, 0, ..] => v4(12),
        [0x2002, ..] => v4(2),
        // Teredo and others that are no address of a computer, and what is for examples
        [0x2001, 0..0x200 | 0xdb8, ..] | [0x3fff, 0..0x1000, ..] => false,
        // All others that are given out begin like this. `::1`, `fc00::`, `fe80::` and `::ffff:127.0.0.1` do not
        [first, ..] => first & 0xe000 == 0x2000,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn address(text: &str) -> WebAddress {
        WebAddress::try_from(text.to_owned()).unwrap()
    }
    fn nobody(name: &str) -> Vec<IpAddr> {
        panic!("nobody has to look up {name}")
    }
    fn some(name: &str) -> Vec<IpAddr> {
        match name {
            "router.example" | "router.a.example" => vec!["192.168.1.1".parse().unwrap()],
            "both.example" => vec!["8.8.8.8".parse().unwrap(), "::1".parse().unwrap()],
            "unknown.example" => vec![],
            _ => vec!["8.8.8.8".parse().unwrap()],
        }
    }
    fn allows(rules: &[&str], text: &str, look: Look) -> bool {
        let rules = rules
            .iter()
            .map(|rule| Rule::try_from((*rule).to_owned()).unwrap());
        may(&rules.collect::<Vec<_>>(), &address(text), look)
    }

    #[test]
    fn a_name_is_only_that_name() {
        let api = ["https://api.example.com"];
        assert!(allows(&api, "https://api.example.com/v1?a=b", nobody));
        assert!(allows(&api, "https://API.example.com:443/", nobody));
        for other in [
            "http://api.example.com/",
            "https://api.example.com:8443/",
            "https://example.com/",
            "https://a.api.example.com/",
            "https://api.example.com.evil.example/",
            "https://api.example.com./",
            "https://evil.example/https://api.example.com",
            "https://127.0.0.1/",
        ] {
            assert!(!allows(&api, other, nobody), "{other}");
        }
        assert!(!allows(&[], "https://example.com/", nobody));
    }

    #[test]
    fn a_star_is_for_all_that_is_before_the_name() {
        let rules = ["https://*.example.com:*", "http://localhost:*"];
        assert!(allows(&rules, "https://a.example.com/", some));
        assert!(allows(&rules, "https://a.b.example.com:8443/", some));
        assert!(allows(&rules, "http://localhost:11434/api", nobody));
        for other in [
            "https://example.com/",
            "https://aexample.com/",
            "https://localhost/",
            "http://127.0.0.1:11434/",
        ] {
            assert!(!allows(&rules, other, nobody), "{other}");
        }
    }

    #[test]
    fn all_of_the_web_is_not_what_is_at_home() {
        let all = ["https://*"];
        assert!(allows(&all, "https://example.com/", some));
        assert!(allows(&all, "https://unknown.example/", some));
        assert!(allows(&all, "https://8.8.8.8/", nobody));
        assert!(!allows(&all, "https://example.com:8443/", some));
        assert!(allows(&["https://*:*"], "https://example.com:8443/", some));
        for home in [
            "https://localhost/",
            "https://a.localhost/",
            "https://printer/",
            "https://printer.local/",
            "https://printer.local./",
            "https://127.0.0.1/",
            "https://0x7f.1/",
            "https://2130706433/",
            "https://0.0.0.0/",
            "https://10.0.0.1/",
            "https://172.16.0.1/",
            "https://192.168.0.1/",
            "https://169.254.169.254/",
            "https://100.64.0.1/",
            "https://[::1]/",
            "https://[::]/",
            "https://[::ffff:127.0.0.1]/",
            "https://[::ffff:8.8.8.8]/",
            "https://[64:ff9b::7f00:1]/",
            "https://[2002:7f00:1::]/",
            "https://[fd00::1]/",
            "https://[fe80::1]/",
        ] {
            assert!(!allows(&all, home, nobody), "{home}");
            assert!(allows(&["local"], home, nobody), "{home}");
        }
        assert!(!allows(&all, "https://router.example/", some));
        assert!(!allows(&all, "https://both.example/", some));
        assert!(allows(&["local"], "http://router.example/", some));
        // With one that leads to both, the system might take either
        assert!(!allows(&["local"], "http://both.example/", some));
        assert!(allows(
            &["local", "https://*"],
            "https://both.example/",
            some
        ));
        // The maker has not written what stands for the star
        assert!(!allows(
            &["https://*.a.example"],
            "https://router.a.example/",
            some
        ));
        assert!(allows(
            &["https://router.example"],
            "https://router.example/",
            nobody
        ));
        let both = ["http://*.a.example", "local"];
        assert!(allows(&both, "http://router.a.example/", some));
        assert!(allows(&["http://*.a.example"], "http://b.a.example/", some));
        assert!(!allows(&["local"], "https://example.com/", some));
    }

    #[test]
    fn all_is_not_what_is_at_home() {
        assert!(allows(&["all"], "https://example.com:8443/", some));
        for other in [
            "http://example.com/",
            "https://router.example/",
            "https://192.168.0.1/",
        ] {
            assert!(!allows(&["all"], other, some), "{other}");
        }
        assert!(allows(&["all", "local"], "https://router.example/", some));
    }

    #[test]
    fn the_page_is_held_to_the_same() {
        let policy = |rules: &[&str]| {
            let rules = rules
                .iter()
                .map(|rule| Rule::try_from((*rule).to_owned()).unwrap());
            policy(&rules.collect::<Vec<_>>(), false)
        };
        let nothing = policy(&[]).unwrap();
        assert!(nothing.starts_with("default-src 'self' "));
        assert!(!nothing.contains('*'), "{nothing}");
        let some = policy(&["https://a.example", "http://*.b.example:*", "https://*"]).unwrap();
        let added = some.strip_prefix(&nothing).unwrap();
        assert_eq!(
            added,
            " https://a.example:443 wss://a.example:443 http://*.b.example:* ws://*.b.example:* https://*:443 wss://*:443"
        );
        let home = policy(&["local"]).unwrap();
        assert!(home.contains(" ws://127.0.0.1:*") && !home.contains("//*:"));
        assert_eq!(policy(&["https://a.example", "all"]), None);
    }

    #[test]
    fn what_is_not_encrypted_can_lead_home() {
        assert!(!allows(&["http://*"], "http://example.com/", some));
        let both = ["http://*", "local"];
        assert!(allows(&both, "http://example.com/", some));
        assert!(allows(&both, "http://192.168.0.1/", nobody));
        assert!(!allows(&both, "https://example.com/", some));
    }

    #[test]
    fn an_address_is_one_of_the_web() {
        for wrong in [
            "",
            "/api",
            "file:///etc/passwd",
            "app://localhost/",
            "ftp://example.com/",
            "https://",
            "https://me@example.com/",
            "https://:secret@example.com/",
        ] {
            assert!(WebAddress::try_from(wrong.to_owned()).is_err(), "{wrong}");
        }
    }

    /// `tests/addresses.json`, which the tests of `src/` read as well.
    #[test]
    fn a_rule_is_read_as_where_it_is_written() {
        let all: serde_json::Value =
            serde_json::from_str(include_str!("../../../tests/addresses.json")).unwrap();
        for (kind, is_right) in [("right", true), ("wrong", false)] {
            for rule in all[kind].as_array().unwrap() {
                let read = serde_json::from_value::<Rule>(rule.clone());
                assert_eq!(read.is_ok(), is_right, "{rule}");
            }
        }
    }
}
