//! The other side: the Rust of the page. It calls the helper by way of what the window has put into the page (`src/page/link.ts`), and
//! the values go there as those of TypeScript do.
#![allow(
    clippy::missing_errors_doc,
    reason = "each says itself what went wrong"
)]
use std::cell::{Cell, RefCell};
use std::collections::BTreeMap;
use std::fmt;
use std::marker::PhantomData;

use js_sys::{Array, Function, Object, Promise, Reflect};
use serde::de::{DeserializeOwned, Visitor};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_wasm_bindgen::preserve;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, future_to_promise, spawn_local};

use crate::bytes::Bytes;
use crate::{Error, Result};

#[wasm_bindgen]
extern "C" {
    type Helper;
    #[wasm_bindgen(method, catch)]
    fn call(
        this: &Helper,
        name: &str,
        values: &Array,
        options: &Object,
    ) -> Result<Promise, JsValue>;
    /// The function gets all values as one list.
    #[wasm_bindgen(method, js_name = onList)]
    fn on_list(this: &Helper, name: &str, handler: &Function);

    type AbortController;
    #[wasm_bindgen(constructor)]
    fn new() -> AbortController;
    #[wasm_bindgen(method, getter)]
    fn signal(this: &AbortController) -> JsValue;
    #[wasm_bindgen(method)]
    fn abort(this: &AbortController);

    type TransformStream;
    #[wasm_bindgen(constructor)]
    fn new() -> TransformStream;
    #[wasm_bindgen(method, getter)]
    fn readable(this: &TransformStream) -> Readable;
    #[wasm_bindgen(method, getter)]
    fn writable(this: &TransformStream) -> Writable;

    #[wasm_bindgen(js_name = ReadableStream)]
    #[derive(Clone)]
    type Readable;
    #[wasm_bindgen(method, catch, js_name = getReader)]
    fn reader(this: &Readable) -> Result<Reader, JsValue>;
    #[wasm_bindgen(method, js_name = cancel)]
    fn cancel_all(this: &Readable) -> Promise;
    type Reader;
    #[wasm_bindgen(method)]
    fn read(this: &Reader) -> Promise;
    #[wasm_bindgen(method)]
    fn cancel(this: &Reader) -> Promise;

    type Writable;
    #[wasm_bindgen(method, js_name = getWriter)]
    fn writer(this: &Writable) -> Writer;
    type Writer;
    #[wasm_bindgen(method)]
    fn write(this: &Writer, value: &JsValue) -> Promise;
    #[wasm_bindgen(method)]
    fn close(this: &Writer) -> Promise;
    #[wasm_bindgen(method, js_name = abort)]
    fn fail(this: &Writer, why: &JsValue) -> Promise;
}

fn error(value: &JsValue) -> Error {
    let text = value
        .dyn_ref::<js_sys::Error>()
        .map(|error| String::from(error.message()))
        .or_else(|| Reflect::get(value, &"message".into()).ok()?.as_string())
        .or_else(|| value.as_string());
    text.map_or_else(|| "it is not known why".into(), Into::into)
}
fn thrown(error: &Error) -> JsValue {
    js_sys::Error::new(&error.to_string()).into()
}
/// For what fails where nobody waits for it.
fn quietly(promise: Promise) {
    spawn_local(async move {
        let _ = JsFuture::from(promise).await;
    });
}
thread_local! {
    static IS_HERE: Cell<bool> = const { Cell::new(false) };
}
/// While a value goes to the helper or comes from it. A `File` and a `Stream` are the number of a value of JavaScript then, and any
/// other format could name the number of one that is not its own.
struct Here(bool);
impl Here {
    fn begin() -> Self {
        Self(IS_HERE.replace(true))
    }
    fn look<E>(error: fn(&'static str) -> E) -> Result<(), E> {
        if IS_HERE.get() {
            Ok(())
        } else {
            Err(error("only the helper gives and takes a file or a stream"))
        }
    }
}
impl Drop for Here {
    fn drop(&mut self) {
        IS_HERE.set(self.0);
    }
}
/// Written as the page writes them: `null` for nothing, objects, and numbers.
fn given(value: &impl Serialize) -> Result<JsValue> {
    let writer = serde_wasm_bindgen::Serializer::new()
        .serialize_missing_as_null(true)
        .serialize_maps_as_objects(true);
    let _here = Here::begin();
    value.serialize(&writer).map_err(|why| error(&why.into()))
}
fn read<T: DeserializeOwned>(value: JsValue) -> Result<T> {
    let _here = Here::begin();
    serde_wasm_bindgen::from_value(value).map_err(|why| error(&why.into()))
}
/// What the window has put into the page.
fn helper() -> Result<Helper> {
    let get = |of: &JsValue, name: &str| {
        Reflect::get(of, &name.into())
            .ok()
            .filter(|one| !one.is_falsy())
    };
    get(&js_sys::global(), "okeruWindow")
        .and_then(|window| get(&window, "helper"))
        .map(JsCast::unchecked_into)
        .ok_or_else(|| "there is no helper here: only the page of an app that was made with one has it, and neither a browser nor a worker".into())
}

// ---- Functions of the helper

/// Tells the helper when nobody waits for the answer any more.
struct Waits {
    stop: AbortController,
    /// From then on it would end the stream that was given.
    is_answered: bool,
}
impl Drop for Waits {
    fn drop(&mut self) {
        if !self.is_answered {
            self.stop.abort();
        }
    }
}
/// Calls a function of the helper, and waits for what it gives.
pub async fn ask<T: DeserializeOwned>(name: &str, values: &impl Serialize) -> Result<T> {
    let helper = helper()?;
    // A function that takes nothing has no list
    let values = given(values)?.dyn_into::<Array>().unwrap_or_default();
    let mut waits = Waits {
        stop: AbortController::new(),
        is_answered: false,
    };
    let options = Object::new();
    let _ = Reflect::set(&options, &"signal".into(), &waits.stop.signal());
    let answer = helper
        .call(name, &values, &options)
        .map_err(|why| error(&why))?;
    let answer = JsFuture::from(answer).await;
    waits.is_answered = true;
    read(answer.map_err(|why| error(&why))?)
}

// ---- Functions that the helper asks

thread_local! {
    /// How whoever asks is told that no answer will come.
    static ASKED: RefCell<BTreeMap<u32, Function>> = const { RefCell::new(BTreeMap::new()) };
    static COUNT: Cell<u32> = const { Cell::new(0) };
}
/// After a panic nothing here goes on. Whoever waits for it would wait for ever.
fn tell_of_panics() {
    let before = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |why| {
        before(why);
        let text = why.payload();
        let text = text
            .downcast_ref::<&str>()
            .copied()
            .or_else(|| text.downcast_ref::<String>().map(String::as_str))
            .unwrap_or("nobody said why");
        let text = JsValue::from(js_sys::Error::new(&format!(
            "the page has panicked: {text}"
        )));
        let all = ASKED.with(|asked| {
            asked
                .try_borrow_mut()
                .map(|mut all| std::mem::take(&mut *all))
        });
        for reject in all.unwrap_or_default().into_values() {
            let _ = reject.call1(&JsValue::NULL, &text);
        }
    }));
}
/// What the helper gives, one after the other.
#[derive(Debug)]
pub struct Arguments(Array);
impl Arguments {
    /// The next one. `name` is for the error.
    pub fn take<T: DeserializeOwned>(&self, name: &str) -> Result<T> {
        let value = self.0.shift();
        // What is left out is `null`, which an `Option` can be
        let value = if value.is_undefined() {
            JsValue::NULL
        } else {
            value
        };
        read(value).map_err(|error| format!("`{name}` does not fit: {error}").into())
    }
    /// There are no more than were taken.
    pub fn end(&self) -> Result<()> {
        match self.0.length() {
            0 => Ok(()),
            _ => Err("this function takes fewer values".into()),
        }
    }
}
/// The page has this function from now on.
pub fn on<F: Future<Output = Result<JsValue>> + 'static>(name: &str, run: fn(Arguments) -> F) {
    // A browser has nobody who asks
    let Ok(helper) = helper() else { return };
    if COUNT.get() == 0 {
        COUNT.set(1);
        tell_of_panics();
    }
    let handler = Closure::<dyn Fn(Array) -> Promise>::new(move |values| {
        let number = COUNT.get();
        COUNT.set(number.wrapping_add(1).max(1));
        let never = Promise::new(&mut |_, reject| {
            ASKED.with_borrow_mut(|all| all.insert(number, reject));
        });
        let answer = future_to_promise(async move {
            let answer = run(Arguments(values)).await;
            ASKED.with_borrow_mut(|all| all.remove(&number));
            answer.map_err(|error| thrown(&error))
        });
        Promise::race(&Array::of2(&answer, &never))
    });
    helper.on_list(name, handler.as_ref().unchecked_ref());
    // As long as the page is there
    handler.forget();
}
/// What a function gives that cannot fail.
pub fn sure(value: impl Serialize) -> Result<JsValue> {
    given(&value)
}
/// What a function gives that may fail.
pub fn perhaps<E: Into<Error>>(value: Result<impl Serialize, E>) -> Result<JsValue> {
    sure(value.map_err(Into::into)?)
}

// ---- What JSON has no room for

impl Serialize for Bytes {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_bytes(self)
    }
}
impl<'de> Deserialize<'de> for Bytes {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct Whole;
        impl Visitor<'_> for Whole {
            type Value = Bytes;
            fn expecting(&self, into: &mut fmt::Formatter<'_>) -> fmt::Result {
                into.write_str("a Uint8Array")
            }
            fn visit_bytes<E>(self, bytes: &[u8]) -> Result<Bytes, E> {
                Ok(bytes.into())
            }
            fn visit_byte_buf<E>(self, bytes: Vec<u8>) -> Result<Bytes, E> {
                Ok(bytes.into())
            }
        }
        deserializer.deserialize_byte_buf(Whole)
    }
}

/// A file or a folder that the person has given to the page: the `FileSystemHandle` of `showOpenFilePicker()` or of the app. The helper
/// has it as a path, and only the page can give one.
#[derive(Clone, Debug, PartialEq)]
pub struct File(JsValue);
impl From<JsValue> for File {
    fn from(handle: JsValue) -> Self {
        Self(handle)
    }
}
impl From<File> for JsValue {
    fn from(file: File) -> Self {
        file.0
    }
}
impl AsRef<JsValue> for File {
    fn as_ref(&self) -> &JsValue {
        &self.0
    }
}
impl Serialize for File {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        Here::look(serde::ser::Error::custom)?;
        preserve::serialize(&self.0, serializer)
    }
}
impl<'de> Deserialize<'de> for File {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Here::look(serde::de::Error::custom)?;
        preserve::deserialize(deserializer).map(Self)
    }
}

/// What comes or goes bit by bit: a `ReadableStream`. One that comes is read with `while let Some(piece) = stream.next().await`, and one
/// that goes is made with [`Stream::new`]. Without a type it is of bytes.
pub struct Stream<T = Bytes> {
    from: Readable,
    reader: Option<Reader>,
    /// Somebody else has it now.
    is_given: Cell<bool>,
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
impl<T> From<Stream<T>> for JsValue {
    fn from(stream: Stream<T>) -> Self {
        stream.is_given.set(true);
        stream.from.clone().into()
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
