//! Puts a value into JSON and what does not fit in there beside it, and takes both apart again.
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::hash::{BuildHasher as _, Hasher as _, RandomState};
use std::mem;
use std::sync::{Arc, LazyLock};

use serde::de::{DeserializeOwned, Error as _};
use serde::ser::{Error as _, SerializeMap as _};
use serde::{Deserialize as _, Deserializer, Serialize, Serializer};

use crate::Result;
use crate::bytes::Bytes;
use crate::page::Link;
use crate::stream::{Begin, Incoming};
use crate::wire::{PIECE, Packed, Part};

/// What goes beside the JSON.
pub enum Goes {
    Bytes(Bytes),
    Stream(Begin),
}

/// What came beside the JSON.
#[derive(Debug)]
pub enum Came {
    Bytes(Vec<u8>),
    Long(Incoming, usize),
    Stream(Incoming),
    Path(String),
}

/// What the JSON of now is about. serde has no way to hand something along.
#[derive(Default)]
struct Inside {
    goes: Option<Vec<Goes>>,
    mark: String,
    came: Vec<Option<Came>>,
}

thread_local! {
    static INSIDE: RefCell<Inside> = RefCell::default();
}

/// Another one each time, so that nothing the maker has in a value is ever taken for it.
fn mark() -> &'static str {
    static MARK: LazyLock<String> =
        LazyLock::new(|| format!("okeru-{:016x}", RandomState::new().build_hasher().finish()));
    &MARK
}

pub fn give<S: Serializer>(serializer: S, what: Goes) -> Result<S::Ok, S::Error> {
    let at = INSIDE.with_borrow_mut(|inside| {
        let goes = inside.goes.as_mut()?;
        goes.push(what);
        Some(goes.len() - 1)
    });
    let at = at.ok_or_else(|| S::Error::custom("only the page of the app can take this"))?;
    let mut map = serializer.serialize_map(Some(1))?;
    map.serialize_entry(mark(), &at)?;
    map.end()
}

pub fn take<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Came, D::Error> {
    let wrong = || D::Error::custom("this is to be bytes, a file or a stream");
    let place = BTreeMap::<String, usize>::deserialize(deserializer).map_err(|_| wrong())?;
    INSIDE.with_borrow_mut(|inside| {
        let at = place.get(&inside.mark).ok_or_else(wrong)?;
        inside
            .came
            .get_mut(*at)
            .and_then(Option::take)
            .ok_or_else(wrong)
    })
}

/// Lets go of what nobody has taken.
pub fn forget() {
    // It is dropped after this, for a stream among it says so to the page
    let came = INSIDE.with_borrow_mut(|inside| mem::take(&mut inside.came));
    drop(came);
}

/// A value on its way, with what is to begin once it has been sent.
#[derive(Debug)]
pub struct Parcel {
    pub packed: Packed,
    pub body: Vec<Bytes>,
    pub begins: Vec<(u32, Begin)>,
}

pub fn pack(value: &(impl Serialize + ?Sized), link: &Arc<Link>) -> Result<Parcel> {
    // One within another happens when a value looks at itself while it is written. Its own is put back then
    let before = INSIDE.replace(Inside {
        goes: Some(vec![]),
        ..Inside::default()
    });
    let json = serde_json::to_vec(value);
    let goes = INSIDE.replace(before).goes.unwrap_or_default();
    let json = json?;
    let mut parcel = Parcel {
        packed: Packed {
            json: json.len(),
            mark: mark().to_owned(),
            parts: vec![],
        },
        body: vec![json.into()],
        begins: vec![],
    };
    for one in goes {
        let part = match one {
            Goes::Bytes(bytes) if bytes.len() <= PIECE => {
                let part = Part::Bytes(bytes.len());
                parcel.body.push(bytes);
                part
            }
            Goes::Bytes(bytes) => {
                let (stream, size) = (link.next(), bytes.len());
                parcel.begins.push((stream, Begin::of(bytes)));
                Part::Long { stream, size }
            }
            Goes::Stream(begin) => {
                let stream = link.next();
                parcel.begins.push((stream, begin));
                Part::Stream(stream)
            }
        };
        parcel.packed.parts.push(part);
    }
    Ok(parcel)
}

/// What came, before anybody has looked at the value. The streams in it are known from now on, so that nothing of them is lost.
#[derive(Debug)]
pub struct Arrived {
    mark: String,
    json: Vec<u8>,
    came: Vec<Option<Came>>,
}

impl Arrived {
    pub fn new(Packed { json, mark, parts }: Packed, mut body: Vec<u8>, link: &Arc<Link>) -> Self {
        let mut rest = body.split_off(json.min(body.len()));
        let came = parts.into_iter().map(|part| {
            Some(match part {
                Part::Bytes(size) => {
                    let after = rest.split_off(size.min(rest.len()));
                    Came::Bytes(mem::replace(&mut rest, after))
                }
                Part::Long { stream, size } => Came::Long(link.incoming(stream), size),
                Part::Stream(stream) => Came::Stream(link.incoming(stream)),
                Part::File(path) => Came::Path(path),
            })
        });
        Self {
            mark,
            json: body,
            came: came.collect(),
        }
    }

    /// What the value has no place for is let go of, and a stream among it is told so.
    pub fn read<T: DeserializeOwned>(self) -> Result<T> {
        self.with(|json| Ok(serde_json::from_slice(json)?))
    }

    pub fn with<T>(self, read: impl FnOnce(&[u8]) -> Result<T>) -> Result<T> {
        let before = INSIDE.replace(Inside {
            goes: None,
            mark: self.mark,
            came: self.came,
        });
        let value = read(&self.json);
        drop(INSIDE.replace(before));
        value
    }
}
