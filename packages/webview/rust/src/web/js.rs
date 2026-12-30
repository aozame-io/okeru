//! What the page has: the side of TypeScript, and the streams of a browser.
use js_sys::{Array, Function, Object, Promise};
use wasm_bindgen::prelude::*;

use crate::Result;

#[wasm_bindgen]
extern "C" {
    pub(super) type Helper;
    #[wasm_bindgen(method, catch)]
    pub(super) fn call(
        this: &Helper,
        name: &str,
        values: &Array,
        options: &Object,
    ) -> Result<Promise, JsValue>;
    /// The function gets all values as one list.
    #[wasm_bindgen(method, js_name = onList)]
    pub(super) fn on_list(this: &Helper, name: &str, handler: &Function);

    pub(super) type AbortController;
    #[wasm_bindgen(constructor)]
    pub(super) fn new() -> AbortController;
    #[wasm_bindgen(method, getter)]
    pub(super) fn signal(this: &AbortController) -> JsValue;
    #[wasm_bindgen(method)]
    pub(super) fn abort(this: &AbortController);

    pub(super) type TransformStream;
    #[wasm_bindgen(constructor)]
    pub(super) fn new() -> TransformStream;
    #[wasm_bindgen(method, getter)]
    pub(super) fn readable(this: &TransformStream) -> Readable;
    #[wasm_bindgen(method, getter)]
    pub(super) fn writable(this: &TransformStream) -> Writable;

    #[wasm_bindgen(js_name = ReadableStream)]
    #[derive(Clone)]
    pub(super) type Readable;
    #[wasm_bindgen(method, catch, js_name = getReader)]
    pub(super) fn reader(this: &Readable) -> Result<Reader, JsValue>;
    #[wasm_bindgen(method, js_name = cancel)]
    pub(super) fn cancel_all(this: &Readable) -> Promise;
    pub(super) type Reader;
    #[wasm_bindgen(method)]
    pub(super) fn read(this: &Reader) -> Promise;
    #[wasm_bindgen(method)]
    pub(super) fn cancel(this: &Reader) -> Promise;

    pub(super) type Writable;
    #[wasm_bindgen(method, js_name = getWriter)]
    pub(super) fn writer(this: &Writable) -> Writer;
    pub(super) type Writer;
    #[wasm_bindgen(method)]
    pub(super) fn write(this: &Writer, value: &JsValue) -> Promise;
    #[wasm_bindgen(method)]
    pub(super) fn close(this: &Writer) -> Promise;
    #[wasm_bindgen(method, js_name = abort)]
    pub(super) fn fail(this: &Writer, why: &JsValue) -> Promise;
}
