//! Bytes and values that come and go piece by piece.
use std::cell::Cell;
use std::fmt;
use std::marker::PhantomData;

use js_sys::Reflect;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_wasm_bindgen::preserve;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};

use super::js::{Readable, Reader, TransformStream, Writer};
use super::{Here, error, given, quietly, thrown};
use crate::Result;
use crate::bytes::Bytes;

/// What comes or goes bit by bit: a `ReadableStream`. One that comes is read with `while let Some(piece) = stream.next().await`, and one
/// that goes is made with [`Stream::new`]. Without a type it is of bytes.
pub struct Stream<T = Bytes> {
    pub(super) from: Readable,
    reader: Option<Reader>,
    /// Somebody else has it now.
    pub(super) is_given: Cell<bool>,
    kind: PhantomData<fn() -> T>,
}
/// Where the function given to [`Stream::new`] puts what is to be read.
pub struct Sink<T = Bytes> {
    writer: Writer,
    kind: PhantomData<fn(T)>,
}
impl<T> fmt::Debug for Sink<T> {
    fn fmt(&self, into: &mut fmt::Formatter<'_>) -> fmt::Result {
        into.write_str("Sink")
    }
}
impl<T: Serialize> Sink<T> {
    /// Waits until the other side has read it. It fails when that wants no more, so end with `?`.
    pub async fn send(&mut self, value: T) -> Result<()> {
        let written = self.writer.write(&given(&value)?);
        JsFuture::from(written).await.map_err(|why| error(&why))?;
        Ok(())
    }
}
impl<T: Serialize + 'static> Stream<T> {
    /// `make` runs beside everything else, and ends the stream when it is done: `Stream::new(async move |into| into.send(…).await)`.
    pub fn new(make: impl AsyncFnOnce(&mut Sink<T>) -> Result<()> + 'static) -> Self {
        let both = TransformStream::new();
        let mut sink = Sink {
            writer: both.writable().writer(),
            kind: PhantomData,
        };
        spawn_local(async move {
            let ends = match make(&mut sink).await {
                Ok(()) => sink.writer.close(),
                Err(error) => sink.writer.fail(&thrown(&error)),
            };
            quietly(ends);
        });
        Self::of(both.readable())
    }
}
impl<T> Stream<T> {
    fn of(from: Readable) -> Self {
        Self {
            from,
            reader: None,
            is_given: Cell::new(false),
            kind: PhantomData,
        }
    }
}
/// Of a `ReadableStream`, such as the body of an answer from the network.
impl<T> From<JsValue> for Stream<T> {
    fn from(stream: JsValue) -> Self {
        Self::of(stream.unchecked_into())
    }
}
impl<T: DeserializeOwned> Stream<T> {
    /// Waits for the next value. Nothing when it is over, which it also is after an error.
    pub async fn next(&mut self) -> Option<Result<T>> {
        if self.is_given.get() {
            return None;
        }
        let next = self.read().await.transpose();
        // It is said once, and after that it is over
        if !matches!(next, Some(Ok(_))) {
            self.is_given.set(true);
        }
        next
    }
    async fn read(&mut self) -> Result<Option<T>> {
        let reader = match &mut self.reader {
            Some(reader) => reader,
            none => none.insert(self.from.reader().map_err(|why| error(&why))?),
        };
        let read = JsFuture::from(reader.read()).await;
        let read = read.map_err(|why| error(&why))?;
        let get = |name: &str| Reflect::get(&read, &name.into()).unwrap_or_default();
        if get("done").is_truthy() {
            return Ok(None);
        }
        crate::web::read(get("value")).map(Some)
    }
}
/// Whoever sends is told that nobody reads it any more.
impl<T> Drop for Stream<T> {
    fn drop(&mut self) {
        if !self.is_given.get() {
            quietly(match &self.reader {
                Some(reader) => reader.cancel(),
                None => self.from.cancel_all(),
            });
        }
    }
}
impl<T> fmt::Debug for Stream<T> {
    fn fmt(&self, into: &mut fmt::Formatter<'_>) -> fmt::Result {
        into.write_str("Stream")
    }
}
impl<T> Serialize for Stream<T> {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        Here::look(serde::ser::Error::custom)?;
        if self.reader.is_some() || self.is_given.replace(true) {
            return Err(serde::ser::Error::custom("a stream can be given once"));
        }
        preserve::serialize(&self.from, serializer)
    }
}
impl<'de, T> Deserialize<'de> for Stream<T> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Here::look(serde::de::Error::custom)?;
        preserve::deserialize(deserializer).map(Self::of)
    }
}
