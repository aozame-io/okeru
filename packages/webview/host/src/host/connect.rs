//! Where the page may connect to (`connect` in the settings of the app). What it loads and sends by itself is held to that by a policy
//! that comes with each of its files (`policy`). What it asks of the window (`src/page/fetch.ts`) is looked at here for each request, and
//! again wherever an answer leads on to: nothing in the page can go around it.
mod home;

use home::{Leads, is_name_at_home, is_public, leads};
pub use home::{Look, look_up};
use serde::Deserialize;
use url::{Host, Url};

use crate::window::WRITTEN;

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
    #[cfg(unix)]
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
        let (is_wide, name) = match (rest.strip_prefix('*'), rest.strip_prefix("*.")) {
            (None, _) => (false, rest),
            (_, Some(name)) => (true, name),
            // Only a name to read the port of
            (Some(after), None) if after.is_empty() || after.starts_with(':') => {
                let port = port_of(&format!("{scheme}://a.example{after}")).ok_or_else(wrong)?;
                return Ok(Self::Web {
                    is_secure,
                    host: Hosts::Any,
                    port: (!is_any_port).then_some(port.1),
                });
            }
            (Some(_), None) => return Err(wrong()),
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
    use std::fmt::Write as _;
    if rules.contains(&Rule::All) {
        return None;
    }
    let own = WRITTEN.trim_end_matches('/');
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

#[cfg(test)]
mod tests;
