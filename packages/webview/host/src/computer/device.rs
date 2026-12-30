//! This computer among others: what it is called, and where it is in its network. A name mostly has that of a person in it, so the maker
//! of the app has to say that it uses this (`device`).
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, UdpSocket};

use serde::Serialize;

/// `deviceInfo()` of `src/inPage.ts`.
#[derive(Debug, Serialize)]
pub struct Device {
    name: String,
    /// The one that leads out of the network comes first.
    addresses: Vec<IpAddr>,
}
pub fn read() -> std::io::Result<Device> {
    let mut addresses: Vec<_> = all()?.into_iter().filter(is_for_others).collect();
    addresses.sort();
    addresses.dedup();
    let first = [
        first(Ipv4Addr::new(192, 0, 2, 1).into()),
        first(PLACE_6.into()),
    ];
    // `false` comes before `true`, and the others stay as they are
    addresses.sort_by_key(|address| (!first.contains(&Some(*address)), address.is_ipv6()));
    let name = name().unwrap_or_default().trim().to_owned();
    Ok(Device { name, addresses })
}

/// Nobody has this address: it is for examples in texts, as 192.0.2.1 is.
const PLACE_6: Ipv6Addr = Ipv6Addr::new(0x2001, 0xdb8, 0, 0, 0, 0, 0, 1);
/// The address that the system would send from. To connect like this sends nothing, it only looks for the way.
fn first(place: IpAddr) -> Option<IpAddr> {
    let own: IpAddr = match place {
        IpAddr::V4(_) => Ipv4Addr::UNSPECIFIED.into(),
        IpAddr::V6(_) => Ipv6Addr::UNSPECIFIED.into(),
    };
    let socket = UdpSocket::bind((own, 0)).ok()?;
    socket.connect((place, 9)).ok()?;
    Some(socket.local_addr().ok()?.ip())
}
/// Not those that only this computer knows, or that say nothing without the name of a card.
fn is_for_others(address: &IpAddr) -> bool {
    match address {
        IpAddr::V4(address) => {
            !address.is_loopback() && !address.is_link_local() && !address.is_unspecified()
        }
        IpAddr::V6(address) => {
            !address.is_loopback() && !address.is_unicast_link_local() && !address.is_unspecified()
        }
    }
}

/// As the person gave it. The name in the network has other letters.
#[cfg(target_os = "macos")]
fn name() -> std::io::Result<String> {
    let said = std::process::Command::new("/usr/sbin/scutil")
        .args(["--get", "ComputerName"])
        .output()?;
    Ok(String::from_utf8_lossy(&said.stdout).into_owned())
}
/// The other name of Windows is all in capitals, and ends after 15 of them.
#[cfg(windows)]
fn name() -> std::io::Result<String> {
    let key =
        windows_registry::LOCAL_MACHINE.open(r"SYSTEM\CurrentControlSet\Services\Tcpip\Parameters");
    key.and_then(|key| key.get_string("Hostname"))
        .map_err(std::io::Error::other)
}
#[cfg(target_os = "linux")]
fn name() -> std::io::Result<String> {
    let given = std::fs::read_to_string("/etc/machine-info").ok();
    let given = given.and_then(|text| crate::computer::os::value_in(&text, "PRETTY_HOSTNAME"));
    given
        .filter(|name| !name.is_empty())
        .map_or_else(|| std::fs::read_to_string("/proc/sys/kernel/hostname"), Ok)
}

#[cfg(unix)]
fn all() -> std::io::Result<Vec<IpAddr>> {
    let mut first = std::ptr::null_mut();
    // SAFETY: it writes where the list begins, or fails
    if unsafe { libc::getifaddrs(&raw mut first) } != 0 {
        return Err(std::io::Error::last_os_error());
    }
    // SAFETY: each one is there until the list is given back, and leads to the next one or to none
    let list = std::iter::successors(unsafe { first.as_ref() }, |one| unsafe {
        one.ifa_next.as_ref()
    });
    // A card can be up with nothing at its other end, as the one of Docker is with no container
    let wanted = (libc::IFF_UP | libc::IFF_RUNNING).cast_unsigned();
    let is_up = |one: &&libc::ifaddrs| one.ifa_flags & wanted == wanted;
    // SAFETY: the family says which of the two forms it has
    let found = list
        .filter(is_up)
        .filter_map(|one| unsafe { address_at(one.ifa_addr) })
        .collect();
    // SAFETY: nothing of it is used after this
    unsafe { libc::freeifaddrs(first) };
    Ok(found)
}
/// # Safety `at` leads to an address of the system, or nowhere.
#[cfg(unix)]
unsafe fn address_at(at: *const libc::sockaddr) -> Option<IpAddr> {
    // SAFETY: it is given so
    let family = i32::from(unsafe { at.as_ref() }?.sa_family);
    match family {
        libc::AF_INET => {
            // SAFETY: the family says that it has this form
            let form = unsafe { at.cast::<libc::sockaddr_in>().read_unaligned() };
            Some(Ipv4Addr::from(form.sin_addr.s_addr.to_ne_bytes()).into())
        }
        libc::AF_INET6 => {
            // SAFETY: the family says that it has this form
            let form = unsafe { at.cast::<libc::sockaddr_in6>().read_unaligned() };
            Some(Ipv6Addr::from(form.sin6_addr.s6_addr).into())
        }
        _ => None,
    }
}
#[cfg(windows)]
fn all() -> std::io::Result<Vec<IpAddr>> {
    use windows_sys::Win32::NetworkManagement::IpHelper::{
        GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER, GAA_FLAG_SKIP_MULTICAST,
        GetAdaptersAddresses, IP_ADAPTER_ADDRESSES_LH,
    };
    use windows_sys::Win32::NetworkManagement::Ndis::IfOperStatusUp;
    use windows_sys::Win32::Networking::WinSock::AF_UNSPEC;
    let flags = GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER;
    let mut size = 32 * 1024;
    // Of numbers with 8 bytes, as the list wants to lie
    let mut room: Vec<u64> = Vec::new();
    // Another card may come between the two questions
    for _ in 0..4 {
        room.resize((size as usize).div_ceil(8), 0);
        // SAFETY: there is as much room as `size` says
        let said = unsafe {
            GetAdaptersAddresses(
                AF_UNSPEC.into(),
                flags,
                std::ptr::null(),
                room.as_mut_ptr().cast(),
                &raw mut size,
            )
        };
        match said {
            0 => break,
            // ERROR_BUFFER_OVERFLOW: `size` says how much it needs
            111 => {}
            // ERROR_NO_DATA: there is no network
            232 => return Ok(vec![]),
            other => return Err(std::io::Error::from_raw_os_error(other.cast_signed())),
        }
    }
    let first = room.as_ptr().cast::<IP_ADAPTER_ADDRESSES_LH>();
    // SAFETY: the list lies in `room`, and each one leads to the next one or to none
    let cards = std::iter::successors(unsafe { first.as_ref() }, |card| unsafe {
        card.Next.as_ref()
    });
    Ok(cards
        .filter(|card| card.OperStatus == IfOperStatusUp)
        .flat_map(|card| {
            // SAFETY: as above
            std::iter::successors(unsafe { card.FirstUnicastAddress.as_ref() }, |one| unsafe {
                one.Next.as_ref()
            })
        })
        // SAFETY: the family says which of the two forms it has
        .filter_map(|one| unsafe { address_at(one.Address.lpSockaddr) })
        .collect())
}
/// # Safety `at` leads to an address of the system, or nowhere.
#[cfg(windows)]
unsafe fn address_at(
    at: *const windows_sys::Win32::Networking::WinSock::SOCKADDR,
) -> Option<IpAddr> {
    use windows_sys::Win32::Networking::WinSock::{AF_INET, AF_INET6, SOCKADDR_IN, SOCKADDR_IN6};
    // SAFETY: it is given so
    match unsafe { at.as_ref() }?.sa_family {
        AF_INET => {
            // SAFETY: the family says that it has this form
            let form = unsafe { at.cast::<SOCKADDR_IN>().read_unaligned() };
            // SAFETY: each of its forms is a number of 4 bytes
            let number = unsafe { form.sin_addr.S_un.S_addr };
            Some(Ipv4Addr::from(number.to_ne_bytes()).into())
        }
        AF_INET6 => {
            // SAFETY: the family says that it has this form
            let form = unsafe { at.cast::<SOCKADDR_IN6>().read_unaligned() };
            // SAFETY: each of its forms has these 16 bytes
            Some(Ipv6Addr::from(unsafe { form.sin6_addr.u.Byte }).into())
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn this_computer_is_known() {
        let device = read().unwrap();
        assert_ne!(device.name, "");
        assert!(device.addresses.iter().all(is_for_others), "{device:?}");
    }

    #[test]
    fn only_addresses_that_others_can_use_are_given() {
        for (address, is_given) in [
            ("192.168.1.5", true),
            ("2001:db8::5", true),
            ("fd00::5", true),
            ("127.0.0.1", false),
            ("169.254.3.4", false),
            ("::1", false),
            ("fe80::1", false),
        ] {
            assert_eq!(
                is_for_others(&address.parse().unwrap()),
                is_given,
                "{address}"
            );
        }
    }
}
