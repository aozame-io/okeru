use wasm_bindgen::prelude::*;

/// Counts them.
#[wasm_bindgen(js_name = countLines)]
#[must_use]
pub fn count_lines(text: &str) -> usize {
    text.lines().count()
}

#[wasm_bindgen]
#[derive(Clone, Copy)]
pub enum Side {
    Left = 1,
    Right,
}
/// Something of each kind that a number can become without a word.
#[wasm_bindgen]
pub struct Sizes {
    pub count: u8,
}
#[wasm_bindgen]
impl Sizes {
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
