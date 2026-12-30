//! What a program has begun, and what that has begun. A shell gives each command a group of its own, and one whose parent has ended belongs
//! to nobody, so they are found by the session that they are in and by their parents.
use std::collections::HashSet;
#[cfg(not(target_os = "macos"))]
use std::fs;
#[cfg(not(target_os = "linux"))]
use std::mem;

/// A program that runs. Its number may come to stand for another one later, but not with the same beginning.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub struct One {
    pub number: libc::pid_t,
    /// In what the system counts in. 0 when it has ended already.
    begun: u64,
}

impl One {
    pub fn now(number: libc::pid_t) -> Self {
        let begun = look(number).map_or(0, |seen| seen.one.begun);
        Self { number, begun }
    }
}

struct Seen {
    one: One,
    parent: libc::pid_t,
}

/// Nothing when it has ended, also when nobody has asked for its code yet.
#[cfg(target_os = "linux")]
fn look(number: libc::pid_t) -> Option<Seen> {
    let said = fs::read(format!("/proc/{number}/stat")).ok()?;
    let said = String::from_utf8_lossy(&said);
    // Its name comes first, in brackets, and may have anything in it
    let mut parts = said.rsplit_once(") ")?.1.split(' ');
    if matches!(parts.next()?, "Z" | "X") {
        return None;
    }
    let parent = parts.next()?.parse().ok()?;
    let begun = parts.nth(17)?.parse().ok()?;
    Some(Seen {
        one: One { number, begun },
        parent,
    })
}

#[cfg(target_os = "linux")]
fn numbers() -> Vec<libc::pid_t> {
    let all = fs::read_dir("/proc").into_iter().flatten().flatten();
    all.filter_map(|entry| entry.file_name().to_str()?.parse().ok())
        .collect()
}

#[cfg(target_os = "macos")]
fn look(number: libc::pid_t) -> Option<Seen> {
    let size = libc::c_int::try_from(size_of::<libc::proc_bsdinfo>()).ok()?;
    // SAFETY: zeros are fine for it, and it is filled with no more than its size.
    let (about, length) = unsafe {
        let mut about: libc::proc_bsdinfo = mem::zeroed();
        let into = (&raw mut about).cast();
        let length = libc::proc_pidinfo(number, libc::PROC_PIDTBSDINFO, 0, into, size);
        (about, length)
    };
    if length != size || about.pbi_status == libc::SZOMB {
        return None;
    }
    let begun = about.pbi_start_tvsec * 1_000_000 + about.pbi_start_tvusec;
    Some(Seen {
        one: One { number, begun },
        parent: about.pbi_ppid.cast_signed(),
    })
}

#[cfg(target_os = "macos")]
fn numbers() -> Vec<libc::pid_t> {
    // More than a Mac lets run
    let mut all = vec![0; 1 << 15];
    let size = libc::c_int::try_from(size_of_val(&*all)).unwrap_or(0);
    // SAFETY: it is filled with no more than its size.
    let count = unsafe { libc::proc_listallpids(all.as_mut_ptr().cast(), size) };
    all.truncate(usize::try_from(count).unwrap_or(0));
    all
}

pub struct Family {
    first: One,
    all: HashSet<One>,
}

impl Family {
    pub fn of(first: One) -> Self {
        let mut own = Self {
            first,
            all: HashSet::from([first]),
        };
        own.look_again();
        own
    }

    /// Takes in those that were begun since, and leaves out those that have ended.
    pub fn look_again(&mut self) {
        let seen: Vec<Seen> = numbers().into_iter().filter_map(look).collect();
        // A session keeps its number for as long as anyone is in it. After that another program may have it
        let is_ours = seen
            .iter()
            .all(|seen| seen.one.number != self.first.number || seen.one == self.first);
        // SAFETY: it takes a number, and only looks.
        let is_in = |one: &One| unsafe { libc::getsid(one.number) } == self.first.number;
        self.all
            .retain(|one| seen.iter().any(|seen| seen.one == *one));
        let session = seen.iter().filter(|seen| is_ours && is_in(&seen.one));
        self.all.extend(session.map(|seen| seen.one));
        loop {
            let parents: HashSet<_> = self.all.iter().map(|one| one.number).collect();
            let children = seen.iter().filter(|seen| parents.contains(&seen.parent));
            let before = self.all.len();
            self.all.extend(children.map(|seen| seen.one));
            if self.all.len() == before {
                break;
            }
        }
    }

    pub fn is_gone(&self) -> bool {
        self.all.is_empty()
    }

    pub fn signal(&self, signal: libc::c_int) {
        for one in &self.all {
            // 0 and less would be groups, and 1 is the system
            if one.number > 1 {
                // SAFETY: it takes two numbers. They were looked at just now.
                unsafe { libc::kill(one.number, signal) };
            }
        }
    }
}
