//! What comes or goes bit by bit. Whoever sends waits for whoever reads.
use std::any::Any;
use std::collections::VecDeque;
use std::fmt;
use std::io::{self, Read, Write};
use std::marker::PhantomData;
use std::sync::{Arc, Condvar, Mutex, PoisonError};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use ts_rs::{Config, TS};

use crate::Result;
use crate::bytes::Bytes;
use crate::pack::{Arrived, Came, Goes, give, pack, take};
use crate::page::Link;
use crate::wire::{Head, Id, PIECE, ROOM};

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

/// How much may still be sent.
#[derive(Debug)]
pub struct Room {
    state: Mutex<(isize, bool)>,
    changed: Condvar,
}
impl Default for Room {
    fn default() -> Self {
        Self {
            state: Mutex::new((ROOM.cast_signed(), false)),
            changed: Condvar::new(),
        }
    }
}
impl Room {
    pub fn taken(&self, bytes: usize) {
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.0 = state.0.saturating_add(bytes.cast_signed());
        self.changed.notify_all();
    }
    /// Nobody reads it any more.
    pub fn close(&self) {
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.1 = true;
        self.changed.notify_all();
    }
    fn wait_for(&self, bytes: usize) -> io::Result<()> {
        let state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        let mut state = self
            .changed
            .wait_while(state, |(room, is_over)| *room <= 0 && !*is_over)
            .unwrap_or_else(PoisonError::into_inner);
        if state.1 {
            return Err(io::Error::new(
                io::ErrorKind::BrokenPipe,
                "the page does not read it any more",
            ));
        }
        state.0 -= bytes.cast_signed();
        Ok(())
    }
}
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

#[derive(Debug)]
enum Chunk {
    Bytes(Vec<u8>),
    Value(Box<Arrived>, usize),
}
#[derive(Debug)]
enum End {
    Good,
    Bad(String),
}
#[derive(Debug, Default)]
struct Queue {
    chunks: VecDeque<Chunk>,
    end: Option<End>,
}
/// What has come of a stream.
#[derive(Debug, Default)]
pub struct Arriving {
    queue: Mutex<Queue>,
    changed: Condvar,
}
impl Arriving {
    fn change(&self, change: impl FnOnce(&mut Queue)) {
        let mut queue = self.queue.lock().unwrap_or_else(PoisonError::into_inner);
        if queue.end.is_none() {
            change(&mut queue);
            self.changed.notify_all();
        }
    }
    pub fn bytes(&self, bytes: Vec<u8>) {
        self.change(|queue| queue.chunks.push_back(Chunk::Bytes(bytes)));
    }
    pub fn value(&self, value: Arrived, size: usize) {
        self.change(|queue| queue.chunks.push_back(Chunk::Value(Box::new(value), size)));
    }
    pub fn end(&self, error: Option<String>) {
        self.change(|queue| queue.end = Some(error.map_or(End::Good, End::Bad)));
    }
    fn next(&self) -> Option<Result<Chunk>> {
        let queue = self.queue.lock().unwrap_or_else(PoisonError::into_inner);
        let mut queue = self
            .changed
            .wait_while(queue, |queue| {
                queue.chunks.is_empty() && queue.end.is_none()
            })
            .unwrap_or_else(PoisonError::into_inner);
        if let Some(chunk) = queue.chunks.pop_front() {
            return Some(Ok(chunk));
        }
        // It is said once, and after that it is over
        match queue.end.replace(End::Good) {
            Some(End::Bad(error)) => Some(Err(error.into())),
            _ => None,
        }
    }
}
/// The end of a stream that is read here. When it goes, the page is told to send no more.
#[derive(Debug)]
pub struct Incoming {
    pub link: Arc<Link>,
    pub id: Id,
    pub arriving: Arc<Arriving>,
    /// What the page has not been told of yet.
    pub taken: usize,
}
impl Incoming {
    fn next(&mut self) -> Option<Result<Chunk>> {
        let next = self.arriving.next()?;
        if let Ok(Chunk::Bytes(bytes)) = &next {
            self.took(bytes.len());
        } else if let Ok(Chunk::Value(_, size)) = &next {
            self.took(*size);
        }
        Some(next)
    }
    fn took(&mut self, bytes: usize) {
        self.taken += bytes;
        // Not for each bit
        if self.taken >= ROOM / 4 {
            let (id, bytes) = (self.id, std::mem::take(&mut self.taken));
            let _ = self.link.send(&Head::Taken { id, bytes }, &[]);
        }
    }
    pub fn whole(mut self, size: usize) -> Result<Bytes> {
        let mut all = Vec::with_capacity(size.min(ROOM));
        while let Some(chunk) = self.next() {
            match chunk? {
                Chunk::Bytes(bytes) => all.extend(bytes),
                Chunk::Value(..) => return Err("bytes were to come here".into()),
            }
        }
        if all.len() == size {
            Ok(all.into())
        } else {
            Err("the page has not sent all of it".into())
        }
    }
}
impl Drop for Incoming {
    fn drop(&mut self) {
        if self.link.read(self.id) {
            let _ = self.link.send(&Head::Cancel { id: self.id }, &[]);
        }
    }
}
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
