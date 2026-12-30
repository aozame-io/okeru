use wasm_bindgen::prelude::*;

/// Counts them.
#[wasm_bindgen(js_name = countLines)]
#[must_use]
pub fn count_lines(text: &str) -> usize {
    text.lines().count()
}
