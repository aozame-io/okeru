//! What comes or goes bit by bit. Whoever sends waits for whoever reads.
mod arriving;
mod room;
use std::any::Any;
use std::io::{Read, Write};
use std::marker::PhantomData;
use std::sync::{Arc, Mutex, PoisonError};
use std::{fmt, io};

use arriving::Chunk;
pub use arriving::{Arriving, Incoming};
pub use room::Room;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use ts_rs::{Config, TS};

use crate::Result;
use crate::bytes::Bytes;
use crate::pack::{Came, Goes, give, pack, take};
use crate::page::Link;
use crate::wire::{Head, Id, PIECE};

/// A `ReadableStream` of the page. One that a function takes is read here, with `for` or as [`Read`], and one that it gives is made with
/// [`Stream::new`] or [`Stream::read_from`]. Without a type it is of bytes.
pub struct Stream<T = Bytes>(Mutex<Option<Kind<T>>>);
enum Kind<T> {
    Came(Reading),
    Made(Make<T>),
}
type Make<T> = Box<dyn FnOnce(&mut Sink<T>) -> Result<()> + Send>;

/// Where the function given to [`Stream::new`] puts what the page is to read.
pub struct Sink<T = Bytes> {
    link: Arc<Link>,
    id: Id,
    room: Arc<Room>,
    kind: PhantomData<fn(T)>,
}

// ---- What goes to the page

/// What sends a stream, once the value that it is in has been sent.
pub struct Begin(Sending);
type Sending = Box<dyn FnOnce(Arc<Link>, Id, Arc<Room>) -> Result<()> + Send>;
impl Begin {
    /// Bytes that the page gets whole.
    pub fn of(bytes: Bytes) -> Self {
        Self(Box::new(move |link, id, room| {
            bytes.chunks(PIECE).try_for_each(|piece| {
                room.wait_for(piece.len())?;
                Ok(link.send(&Head::Data { id, packed: None }, &[piece])?)
            })
        }))
    }
    pub fn run(self, link: &Arc<Link>, id: Id, room: Arc<Room>) {
        let done = crate::run::caught(|| self.0(link.clone(), id, room));
        let error = done.err().map(|error| error.to_string());
        link.sent(id);
        // When the page is gone, there is nobody to tell
        let _ = link.send(&Head::End { id, error }, &[]);
    }
}
impl<T: Serialize + 'static> Sink<T> {
    /// Waits while the page has not read what was sent before.
    ///
    /// # Errors
    /// When the page wants no more, so end with `?`.
    pub fn send(&mut self, value: T) -> Result<()> {
        if let Some(bytes) = (&value as &dyn Any).downcast_ref::<Bytes>() {
            return Ok(self.bytes(bytes)?);
        }
        let mut parcel = pack(&value, &self.link)?;
        let body: Vec<&[u8]> = parcel.body.iter().map(|part| &**part).collect();
        self.room
            .wait_for(body.iter().map(|part| part.len()).sum())?;
        let (id, packed) = (self.id, Some(parcel.packed));
        let begins = self.link.begins(std::mem::take(&mut parcel.begins));
        self.link.send(&Head::Data { id, packed }, &body)?;
        begins.go();
        Ok(())
    }
}
impl<T> Sink<T> {
    fn bytes(&self, bytes: &[u8]) -> io::Result<()> {
        let id = self.id;
        bytes.chunks(PIECE).try_for_each(|piece| {
            self.room.wait_for(piece.len())?;
            self.link.send(&Head::Data { id, packed: None }, &[piece])
        })
    }
}
impl Write for Sink<Bytes> {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.bytes(bytes)?;
        Ok(bytes.len())
    }
    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

// ---- What comes from the page

/// With what is left of a piece that was longer than wanted.
struct Reading {
    from: Incoming,
    rest: io::Cursor<Vec<u8>>,
}

// ---- What the function has

impl<T: Serialize + 'static> Stream<T> {
    /// `make` runs on a thread of its own once the page has the stream, and ends it when it is done.
    pub fn new(make: impl FnOnce(&mut Sink<T>) -> Result<()> + Send + 'static) -> Self {
        Self(Mutex::new(Some(Kind::Made(Box::new(make)))))
    }
}
impl Stream<Bytes> {
    /// All that this gives, such as a file.
    pub fn read_from(mut from: impl Read + Send + 'static) -> Self {
        Self::new(move |into| {
            let mut piece = vec![0; PIECE / 4];
            loop {
                match from.read(&mut piece) {
                    Ok(0) => return Ok(()),
                    Ok(length) => into.write_all(piece.get(..length).unwrap_or_default())?,
                    Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                    Err(error) => return Err(error.into()),
                }
            }
        })
    }
}
impl<T> Stream<T> {
    fn kind(&mut self) -> &mut Option<Kind<T>> {
        self.0.get_mut().unwrap_or_else(PoisonError::into_inner)
    }
    fn reading(&mut self) -> Result<Option<&mut Reading>> {
        match self.kind() {
            Some(Kind::Came(reading)) => Ok(Some(reading)),
            Some(Kind::Made(_)) => Err("only the page can read a stream that is made here".into()),
            None => Ok(None),
        }
    }
}
impl<T: DeserializeOwned + 'static> Iterator for Stream<T> {
    type Item = Result<T>;
    fn next(&mut self) -> Option<Result<T>> {
        let reading = match self.reading() {
            Ok(reading) => reading?,
            Err(error) => {
                *self.kind() = None;
                return Some(Err(error));
            }
        };
        let chunk = match reading.from.next()? {
            Ok(chunk) => chunk,
            Err(error) => return Some(Err(error)),
        };
        Some(match chunk {
            Chunk::Value(value, _) => value.read(),
            Chunk::Bytes(bytes) => {
                let bytes: Box<dyn Any> = Box::new(Bytes::from(bytes));
                bytes
                    .downcast()
                    .map(|bytes| *bytes)
                    .map_err(|_| "the page has sent bytes in a stream of something else".into())
            }
        })
    }
}
impl Read for Stream<Bytes> {
    fn read(&mut self, into: &mut [u8]) -> io::Result<usize> {
        if into.is_empty() {
            return Ok(0);
        }
        let Some(reading) = self.reading().map_err(io::Error::other)? else {
            return Ok(0);
        };
        loop {
            let read = reading.rest.read(into)?;
            if read > 0 {
                return Ok(read);
            }
            match reading.from.next().transpose().map_err(io::Error::other)? {
                None => return Ok(0),
                Some(Chunk::Bytes(bytes)) => reading.rest = io::Cursor::new(bytes),
                Some(Chunk::Value(..)) => {
                    return Err(io::Error::other("a stream of bytes has to give Uint8Array"));
                }
            }
        }
    }
}
impl<T> fmt::Debug for Sink<T> {
    fn fmt(&self, into: &mut fmt::Formatter<'_>) -> fmt::Result {
        into.write_str("Sink")
    }
}
impl fmt::Debug for Begin {
    fn fmt(&self, into: &mut fmt::Formatter<'_>) -> fmt::Result {
        into.write_str("Begin")
    }
}
impl<T> fmt::Debug for Stream<T> {
    fn fmt(&self, into: &mut fmt::Formatter<'_>) -> fmt::Result {
        into.write_str("Stream")
    }
}
impl<T: Serialize + DeserializeOwned + 'static> Serialize for Stream<T> {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let kind = self.0.lock().unwrap_or_else(PoisonError::into_inner).take();
        let Some(kind) = kind else {
            return Err(serde::ser::Error::custom("a stream can be given once"));
        };
        let make: Make<T> = match kind {
            Kind::Made(make) => make,
            // Straight back to the page
            Kind::Came(reading) => Box::new(move |into| {
                let stream = Self(Mutex::new(Some(Kind::Came(reading))));
                stream
                    .into_iter()
                    .try_for_each(|one: Result<T>| into.send(one?))
            }),
        };
        let begin = Begin(Box::new(move |link, id, room| {
            make(&mut Sink {
                link,
                id,
                room,
                kind: PhantomData,
            })
        }));
        give(serializer, Goes::Stream(begin))
    }
}
impl<'de, T> Deserialize<'de> for Stream<T> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        match take(deserializer)? {
            Came::Stream(from) | Came::Long(from, _) => {
                let rest = io::Cursor::default();
                Ok(Self(Mutex::new(Some(Kind::Came(Reading { from, rest })))))
            }
            Came::Bytes(_) | Came::Path(_) => {
                Err(serde::de::Error::custom("this is to be a ReadableStream"))
            }
        }
    }
}
impl<T: TS + 'static> TS for Stream<T> {
    type WithoutGenerics = Stream<ts_rs::Dummy>;
    type OptionInnerType = Self;
    fn name(config: &Config) -> String {
        format!("ReadableStream<{}>", T::name(config))
    }
    fn inline(config: &Config) -> String {
        format!("ReadableStream<{}>", T::inline(config))
    }
    fn visit_dependencies(visitor: &mut impl ts_rs::TypeVisitor)
    where
        Self: 'static,
    {
        T::visit_dependencies(visitor);
    }
    fn visit_generics(visitor: &mut impl ts_rs::TypeVisitor)
    where
        Self: 'static,
    {
        T::visit_generics(visitor);
        visitor.visit::<T>();
    }
}
