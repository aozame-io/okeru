//! A class for the page.
use wasm_bindgen::prelude::*;

/// Some words.
#[wasm_bindgen]
#[derive(Debug)]
pub struct Words(Vec<String>);

#[wasm_bindgen]
impl Words {
    /// `new Words(…)`.
    #[wasm_bindgen(constructor)]
    #[must_use]
    pub fn new(text: &str) -> Self {
        Self(text.split_whitespace().map(String::from).collect())
    }

    /// How many there are.
    #[must_use]
    pub fn say(&self) -> String {
        format!("{} words", self.0.len())
    }
}
