//! The page that has called, and what is under way with it.
use std::collections::HashMap;
use std::hash::{BuildHasher as _, Hasher as _, RandomState};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Arc, Mutex, MutexGuard};
use std::{io, mem};

use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::locked::locked;
use crate::pack::{Arrived, Parcel, pack};
use crate::stream::{Arriving, Begin, Incoming, Room};
use crate::wire::{Frame, Head, Id, PageNumber};
use crate::{Error, Result, function, run, wire};

const GONE: &str = "the page has been closed or loaded again";

/// The page that called this function. A function that takes this gets it by itself: the page does not give it.
///
/// It can be kept and sent to another thread, and then called again at any time while the page is open.
#[derive(Clone, Debug)]
pub struct Page {
    link: Arc<Link>,
    is_stopped: Arc<AtomicBool>,
}

impl Page {
    /// Whether the page does not wait for this call any more: its `AbortSignal` says so, or the page is gone. Look at it in long work.
    #[must_use]
    pub fn is_stopped(&self) -> bool {
        self.is_stopped.load(Ordering::Relaxed) || self.link.state().is_gone
    }

    #[doc(hidden)]
    pub fn ask<T: DeserializeOwned>(&self, name: &str, values: &impl Serialize) -> Result<T> {
        self.link.call(name, values)?.read()
    }
}

fn random() -> u32 {
    let [first, second, third, fourth, ..] =
        RandomState::new().build_hasher().finish().to_le_bytes();
    u32::from_le_bytes([first, second, third, fourth])
}

/// Everything with one page.
#[derive(Debug)]
pub struct Link {
    number: PageNumber,
    next: AtomicU32,
    state: Mutex<State>,
}

#[derive(Debug, Default)]
struct State {
    is_gone: bool,
    /// What the page has called, and whether it still waits.
    calls: HashMap<Id, Arc<AtomicBool>>,
    /// What waits for an answer of the page.
    asks: HashMap<Id, Sender<Result<Arrived>>>,
    comes: HashMap<Id, Arc<Arriving>>,
    goes: HashMap<Id, Arc<Room>>,
}

/// Streams that begin once the page has heard of them. When it does not come to that, they never do.
#[must_use]
#[derive(Debug)]
pub struct Begins {
    link: Arc<Link>,
    all: Vec<(Id, Arc<Room>, Begin)>,
}

impl Begins {
    pub fn go(self) {
        for (id, room, begin) in self.all {
            let link = Arc::clone(&self.link);
            run::thread(move || begin.run(&link, id, room));
        }
    }
}

impl Link {
    pub fn new(number: PageNumber) -> Arc<Self> {
        Arc::new(Self {
            number,
            // A page may still answer what the helper before this one has asked. That must not fit to a question of this one
            next: AtomicU32::new(random()),
            state: Mutex::default(),
        })
    }

    fn state(&self) -> MutexGuard<'_, State> {
        locked(&self.state)
    }

    pub fn next(&self) -> Id {
        self.next.fetch_add(1, Ordering::Relaxed)
    }

    pub fn send(&self, head: &Head, body: &[&[u8]]) -> io::Result<()> {
        run::send(|into| wire::write(into, self.number, head, body))
    }

    /// A stream that the page has told of.
    pub fn incoming(self: &Arc<Self>, id: Id) -> Incoming {
        let arriving = Arc::<Arriving>::default();
        // No page of okeru gives a number twice
        let before = self.state().comes.insert(id, Arc::clone(&arriving));
        if let Some(before) = before {
            before.end(Some(GONE.to_owned()));
        }
        Incoming {
            link: Arc::clone(self),
            id,
            arriving,
            taken: 0,
        }
    }

    /// Nobody reads this one any more. Whether the page still sends.
    pub fn read(&self, id: Id) -> bool {
        self.state().comes.remove(&id).is_some()
    }

    pub fn begins(self: &Arc<Self>, begins: Vec<(Id, Begin)>) -> Begins {
        let mut state = self.state();
        let is_gone = state.is_gone;
        let all = begins.into_iter().map(|(id, begin)| {
            let room = Arc::<Room>::default();
            if is_gone {
                room.close();
            }
            state.goes.insert(id, Arc::clone(&room));
            (id, room, begin)
        });
        Begins {
            all: all.collect(),
            link: Arc::clone(self),
        }
    }

    pub fn sent(&self, id: Id) {
        self.state().goes.remove(&id);
    }

    /// With what begins after it.
    fn parcel(
        self: &Arc<Self>,
        parcel: Parcel,
        head: impl FnOnce(wire::Packed) -> Head,
    ) -> io::Result<()> {
        let begins = self.begins(parcel.begins);
        let body: Vec<&[u8]> = parcel.body.iter().map(|part| &**part).collect();
        self.send(&head(parcel.packed), &body)?;
        begins.go();
        Ok(())
    }

    fn call(self: &Arc<Self>, name: &str, values: &impl Serialize) -> Result<Arrived> {
        let parcel = pack(values, self)?;
        let (id, name) = (self.next(), name.to_owned());
        let (give, answer) = channel();
        {
            let mut state = self.state();
            if state.is_gone {
                return Err(GONE.into());
            }
            state.asks.insert(id, give);
        }
        self.parcel(parcel, |packed| Head::Call { id, name, packed })?;
        answer.recv().map_err(|_| Error::from(GONE))?
    }

    /// Nothing here may wait: all that comes from any page comes through this.
    pub fn take(self: &Arc<Self>, Frame { head, body, .. }: Frame) {
        match head {
            Head::Call { id, name, packed } => {
                let is_stopped = Arc::<AtomicBool>::default();
                let before = self.state().calls.insert(id, Arc::clone(&is_stopped));
                if let Some(before) = before {
                    before.store(true, Ordering::Relaxed);
                }
                let arrived = Arrived::new(packed, body, self);
                let page = Page {
                    link: Arc::clone(self),
                    is_stopped,
                };
                run::thread(move || page.answer(id, &name, arrived));
            }
            Head::Answer { id, packed } => {
                let arrived = Arrived::new(packed, body, self);
                let asked = self.state().asks.remove(&id);
                if let Some(give) = asked {
                    let _ = give.send(Ok(arrived));
                }
            }
            Head::Fail { id, error } => {
                let asked = self.state().asks.remove(&id);
                if let Some(give) = asked {
                    let _ = give.send(Err(error.into()));
                }
            }
            Head::Stop { id } => {
                if let Some(is_stopped) = self.state().calls.get(&id) {
                    is_stopped.store(true, Ordering::Relaxed);
                }
            }
            Head::Data { id, packed } => {
                let size = body.len();
                let comes = self.state().comes.get(&id).cloned();
                match (packed, comes) {
                    (Some(packed), comes) => {
                        // Also when nobody reads it any more, so that the streams in it are told
                        let value = Arrived::new(packed, body, self);
                        if let Some(comes) = comes {
                            comes.value(value, size);
                        }
                    }
                    (None, Some(comes)) => comes.bytes(body),
                    (None, None) => {}
                }
            }
            Head::End { id, error } => {
                let comes = self.state().comes.remove(&id);
                if let Some(comes) = comes {
                    comes.end(error);
                }
            }
            Head::Taken { id, bytes } => {
                if let Some(room) = self.state().goes.get(&id) {
                    room.taken(bytes);
                }
            }
            Head::Cancel { id } => {
                if let Some(room) = self.state().goes.get(&id) {
                    room.close();
                }
            }
            Head::Gone => self.gone(),
        }
    }

    /// Whoever waits for this page is told, so that no thread stays for ever.
    pub fn gone(&self) {
        let mut state = self.state();
        state.is_gone = true;
        let State {
            calls,
            asks,
            comes,
            goes,
            ..
        } = mem::take(&mut *state);
        state.is_gone = true;
        drop(state);
        drop(asks);
        for is_stopped in calls.values() {
            is_stopped.store(true, Ordering::Relaxed);
        }
        for one in comes.values() {
            one.end(Some(GONE.to_owned()));
        }
        for one in goes.values() {
            one.close();
        }
    }
}

impl Page {
    fn answer(self, id: Id, name: &str, arrived: Arrived) {
        let link = Arc::clone(&self.link);
        let done = run::caught(|| function::call(name, arrived, self));
        link.state().calls.remove(&id);
        let sent =
            done.and_then(|parcel| Ok(link.parcel(parcel, |packed| Head::Answer { id, packed })?));
        if let Err(error) = sent {
            let error = error.to_string();
            let _ = link.send(&Head::Fail { id, error }, &[]);
        }
    }

    pub(crate) fn parcel(&self, value: &impl Serialize) -> Result<Parcel> {
        pack(value, &self.link)
    }
}
