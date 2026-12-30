//! Functions of each kind that a page may call.
use wasm_bindgen::prelude::*;

/// Counts them.
#[wasm_bindgen(js_name = countLines)]
#[must_use]
pub fn count_lines(text: &str) -> usize {
    text.lines().count()
}

/// In a namespace, and with as many values as there are.
#[wasm_bindgen(js_namespace = tools, variadic)]
#[must_use]
pub fn sum(first: u8, others: Vec<u8>) -> u32 {
    others.into_iter().map(u32::from).sum::<u32>() + u32::from(first)
}

/// An `enum` of the page.
#[wasm_bindgen]
#[derive(Clone, Copy, Debug)]
pub enum Side {
    /// Not 0, so that a page which counts from there is seen to be wrong.
    Left = 1,
    /// The other one.
    Right,
}

/// Something of each kind that a number can become without a word.
#[wasm_bindgen]
#[derive(Debug)]
pub struct Sizes {
    /// A field that the page can change.
    pub count: u8,
}

#[wasm_bindgen]
impl Sizes {
    /// `new Sizes(…)`.
    #[wasm_bindgen(constructor)]
    #[must_use]
    pub fn new(count: u8, side: Side, large: Option<u64>) -> Self {
        let _ = (side, large);
        Self { count }
    }

    /// All of them together.
    pub fn add(&mut self, part: f64, whole: Option<i16>, all: Vec<u32>, is_new: bool) -> f64 {
        let whole = f64::from(whole.unwrap_or_default());
        let all: f64 = all.into_iter().map(f64::from).sum();
        part + whole + all + f64::from(self.count) + f64::from(u8::from(is_new))
    }
}
