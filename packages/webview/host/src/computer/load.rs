//! How much this computer has to do, and how much room it has left (`load`). Only numbers, and nothing about who uses it.
use std::io::{Error, Result};

use serde::Serialize;

/// The page makes `systemLoad()` of two of them (`src/page/load.ts`): what the processors do is known only between two moments.
#[derive(Debug, Serialize)]
pub struct Load {
    /// Since the computer was started, in a measure of the system.
    cpu: Part,
    /// In bytes.
    memory: Part,
    /// In bytes, where the person has their files.
    disk: Part,
}
#[derive(Clone, Copy, Debug, Serialize)]
struct Part {
    used: u64,
    total: u64,
}
pub fn read() -> Result<Load> {
    Ok(Load {
        cpu: cpu()?,
        memory: memory()?,
        disk: disk()?,
    })
}

#[cfg(target_os = "linux")]
fn cpu() -> Result<Part> {
    let text = std::fs::read_to_string("/proc/stat")?;
    cpu_in(&text).ok_or_else(|| Error::other("/proc/stat has another form"))
}
/// `cpu  user nice system idle iowait irq softirq steal …`. What comes after these is in `user` and `nice` already.
#[cfg(any(target_os = "linux", test))]
fn cpu_in(text: &str) -> Option<Part> {
    let numbers = text.lines().next()?.strip_prefix("cpu ")?;
    let numbers = numbers.split_whitespace().take(8).map(str::parse);
    let numbers: Vec<u64> = numbers.collect::<std::result::Result<_, _>>().ok()?;
    let total = numbers.iter().sum();
    let idle = numbers.get(3)? + numbers.get(4).unwrap_or(&0);
    Some(Part {
        used: total - idle,
        total,
    })
}
#[cfg(target_os = "linux")]
fn memory() -> Result<Part> {
    let text = std::fs::read_to_string("/proc/meminfo")?;
    memory_in(&text).ok_or_else(|| Error::other("/proc/meminfo has another form"))
}
/// `MemTotal:       16000000 kB`
#[cfg(any(target_os = "linux", test))]
fn memory_in(text: &str) -> Option<Part> {
    let of = |name: &str| -> Option<u64> {
        let line = text.lines().find_map(|line| line.strip_prefix(name))?;
        let number: u64 = line.split_whitespace().next()?.parse().ok()?;
        Some(number * 1024)
    };
    let total = of("MemTotal:")?;
    Some(Part {
        used: total.saturating_sub(of("MemAvailable:")?),
        total,
    })
}
#[cfg(unix)]
fn home() -> Result<std::ffi::CString> {
    use std::os::unix::ffi::OsStringExt;
    let home = std::env::var_os("HOME").unwrap_or_else(|| "/".into());
    std::ffi::CString::new(home.into_vec()).map_err(Error::other)
}
#[cfg(target_os = "linux")]
fn disk() -> Result<Part> {
    // SAFETY: only numbers, which may be 0
    let mut said: libc::statvfs64 = unsafe { std::mem::zeroed() };
    // SAFETY: there is a path that ends, and room for the answer
    if unsafe { libc::statvfs64(home()?.as_ptr(), &raw mut said) } != 0 {
        return Err(Error::last_os_error());
    }
    Ok(room(said.f_blocks, said.f_bavail, said.f_frsize))
}
/// `free`: what the person can still use. The system may keep some more for itself.
#[cfg(unix)]
fn room(blocks: u64, free: u64, size: u64) -> Part {
    Part {
        used: blocks.saturating_sub(free) * size,
        total: blocks * size,
    }
}

#[cfg(target_os = "macos")]
mod mac {
    use std::io::{Error, Result};
    use std::sync::LazyLock;

    /// Asked for once: the system counts each time that it was given out.
    #[expect(
        deprecated,
        reason = "the other crate has the same, and would be one more"
    )]
    static HOST: LazyLock<libc::mach_port_t> = LazyLock::new(|| {
        // SAFETY: it takes nothing
        unsafe { libc::mach_host_self() }
    });

    /// What the system counts about the whole computer, in a form of `T`.
    ///
    /// # Safety `T` is the form of `flavor`, and has only numbers.
    pub unsafe fn count<T>(flavor: libc::c_int) -> Result<T> {
        // SAFETY: only numbers, which may be 0
        let mut said: T = unsafe { std::mem::zeroed() };
        let mut size = u32::try_from(size_of::<T>() / 4).map_err(Error::other)?;
        // SAFETY: `size` says how much room there is, in numbers of 4 bytes. An older system fills less of it
        let failed = unsafe {
            libc::host_statistics64(*HOST, flavor, (&raw mut said).cast(), &raw mut size)
        };
        if failed == 0 {
            Ok(said)
        } else {
            Err(Error::other(format!("the system gives no count: {failed}")))
        }
    }
}
#[cfg(target_os = "macos")]
fn cpu() -> Result<Part> {
    // SAFETY: this is the form of it
    let said: libc::host_cpu_load_info = unsafe { mac::count(libc::HOST_CPU_LOAD_INFO) }?;
    let total = said.cpu_ticks.iter().map(|ticks| u64::from(*ticks)).sum();
    let idle = said.cpu_ticks[2];
    Ok(Part {
        used: total - u64::from(idle),
        total,
    })
}
/// As the Activity Monitor counts it: what the apps have, what cannot be moved, and what was made smaller. Files that are only kept for
/// later go away by themselves.
#[cfg(target_os = "macos")]
fn memory() -> Result<Part> {
    // SAFETY: this is the form of it
    let said: libc::vm_statistics64 = unsafe { mac::count(libc::HOST_VM_INFO64) }?;
    let apps = said
        .internal_page_count
        .saturating_sub(said.purgeable_count);
    let pages =
        u64::from(apps) + u64::from(said.wire_count) + u64::from(said.compressor_page_count);
    let mut total: u64 = 0;
    let mut length = size_of::<u64>();
    // SAFETY: there is room for the number, and `length` says how much. The second one has nothing to do with memory
    let (failed, size) = unsafe {
        let failed = libc::sysctlbyname(
            c"hw.memsize".as_ptr(),
            (&raw mut total).cast(),
            &raw mut length,
            std::ptr::null_mut(),
            0,
        );
        (failed, libc::sysconf(libc::_SC_PAGESIZE))
    };
    if failed != 0 {
        return Err(Error::last_os_error());
    }
    let size = u64::try_from(size).map_err(Error::other)?;
    Ok(Part {
        used: (pages * size).min(total),
        total,
    })
}
#[cfg(target_os = "macos")]
fn disk() -> Result<Part> {
    // SAFETY: only numbers, which may be 0
    let mut said: libc::statfs = unsafe { std::mem::zeroed() };
    // SAFETY: there is a path that ends, and room for the answer
    if unsafe { libc::statfs(home()?.as_ptr(), &raw mut said) } != 0 {
        return Err(Error::last_os_error());
    }
    Ok(room(said.f_blocks, said.f_bavail, said.f_bsize.into()))
}

#[cfg(windows)]
fn done(said: windows_sys::core::BOOL) -> Result<()> {
    if said == 0 {
        Err(Error::last_os_error())
    } else {
        Ok(())
    }
}
#[cfg(windows)]
fn cpu() -> Result<Part> {
    use windows_sys::Win32::Foundation::FILETIME;
    use windows_sys::Win32::System::Threading::GetSystemTimes;
    let [mut idle, mut system, mut apps] = [FILETIME::default(); 3];
    // SAFETY: there is room for the three
    done(unsafe { GetSystemTimes(&raw mut idle, &raw mut system, &raw mut apps) })?;
    let [idle, system, apps] = [idle, system, apps]
        .map(|time| (u64::from(time.dwHighDateTime) << 32) | u64::from(time.dwLowDateTime));
    // That of the system has the idle one in it
    let total = system + apps;
    Ok(Part {
        used: total.saturating_sub(idle),
        total,
    })
}
#[cfg(windows)]
fn memory() -> Result<Part> {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut said = MEMORYSTATUSEX {
        dwLength: u32::try_from(size_of::<MEMORYSTATUSEX>()).map_err(Error::other)?,
        ..Default::default()
    };
    // SAFETY: it says how long it is
    done(unsafe { GlobalMemoryStatusEx(&raw mut said) })?;
    Ok(Part {
        used: said.ullTotalPhys.saturating_sub(said.ullAvailPhys),
        total: said.ullTotalPhys,
    })
}
#[cfg(windows)]
fn disk() -> Result<Part> {
    use std::os::windows::ffi::OsStrExt;
    let home = std::env::var_os("USERPROFILE").unwrap_or_else(|| r"C:\".into());
    let home: Vec<u16> = home.encode_wide().chain([0]).collect();
    let (mut free, mut total) = (0, 0);
    // SAFETY: there is a path that ends, and room for both numbers
    done(unsafe {
        windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(
            home.as_ptr(),
            &raw mut free,
            &raw mut total,
            std::ptr::null_mut(),
        )
    })?;
    Ok(Part {
        used: total.saturating_sub(free),
        total,
    })
}

/// `window`: what Windows knows it by.
#[cfg(windows)]
pub fn is_seen(window: isize) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{IsIconic, IsWindowVisible};
    let window = window as *mut core::ffi::c_void;
    // SAFETY: a window that is gone is not seen
    unsafe { IsWindowVisible(window) != 0 && IsIconic(window) == 0 }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn this_computer_has_a_load() {
        let load = read().unwrap();
        for part in [load.cpu, load.memory, load.disk] {
            assert!(part.used > 0 && part.used <= part.total, "{load:?}");
        }
        // Nothing that this is tried on has less than 1 GB, or as much as 64 TB
        for part in [load.memory, load.disk] {
            assert!((1 << 30..1 << 46).contains(&part.total), "{load:?}");
        }
        let later = read().unwrap().cpu;
        assert!(later.total >= load.cpu.total && later.used >= load.cpu.used);
    }

    #[test]
    fn linux_is_read_as_it_is_written() {
        let part = cpu_in("cpu  10 20 30 400 50 6 7 8 9 10\ncpu0 1 2 3 4\n").unwrap();
        assert_eq!((part.used, part.total), (81, 531));
        assert!(cpu_in("intr 1").is_none());
        let part = memory_in("MemTotal: 1000 kB\nMemFree: 1 kB\nMemAvailable:  600 kB\n").unwrap();
        assert_eq!((part.used, part.total), (400 * 1024, 1000 * 1024));
    }
}
