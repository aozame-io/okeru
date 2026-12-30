//! ファイルの中身をバイトのまま覚えておき、言葉のある場所を探す。1 つの Worker に 1 つずつ動くので、同時に 2 か所から
//! 触られることは無い。
use std::cell::RefCell;

use wasm_bindgen::prelude::*;

/// 行が長すぎるときに見せる長さ（バイト）
const LINE: usize = 400;

/// 見つけた場所
#[wasm_bindgen(getter_with_clone)]
#[derive(Debug, PartialEq, Eq)]
pub struct Hit {
    /// `put` に渡した番号
    pub file: u32,
    /// 1 から数える
    pub line: usize,
    /// 行の頭から、JavaScript の文字数（UTF-16）で
    pub column: usize,
    /// その行。長ければ、頭だけ
    pub text: String,
}

thread_local! {
    static FILES: RefCell<Vec<Option<Vec<u8>>>> = RefCell::default();
}

/// 中身を覚える。番号が同じ前のものは忘れる
#[wasm_bindgen]
pub fn put(file: u32, bytes: Vec<u8>) {
    FILES.with_borrow_mut(|files| {
        let at = file as usize;
        if files.len() <= at {
            files.resize_with(at + 1, || None);
        }
        if let Some(place) = files.get_mut(at) {
            *place = Some(bytes);
        }
    });
}
/// 中身を忘れる
#[wasm_bindgen]
pub fn forget(file: u32) {
    FILES.with_borrow_mut(|files| {
        if let Some(one) = files.get_mut(file as usize) {
            *one = None;
        }
    });
}
/// `most` か所まで探す。大文字と小文字は、英字だけ同じと見ることができる
#[wasm_bindgen]
#[must_use]
pub fn find(words: &str, ignores_case: bool, most: usize) -> Vec<Hit> {
    let mut found = vec![];
    FILES.with_borrow(|files| {
        for (file, text) in (0..).zip(files) {
            if let Some(text) = text {
                look(file, text, words.as_bytes(), ignores_case, most, &mut found);
            }
        }
    });
    found
}

#[expect(
    clippy::naive_bytecount,
    reason = "数えるのは見つけた場所の間だけ。クレートを足すほどではない"
)]
#[expect(
    clippy::indexing_slicing,
    reason = "場所はどれも text の中で見つけたもの。全部のファイルを通る、いちばん急ぐ所"
)]
fn look(
    file: u32,
    text: &[u8],
    words: &[u8],
    ignores_case: bool,
    most: usize,
    found: &mut Vec<Hit>,
) {
    let Some((&first, rest)) = words.split_first() else {
        return;
    };
    let other = if ignores_case {
        first.to_ascii_lowercase() ^ if first.is_ascii_alphabetic() { 0x20 } else { 0 }
    } else {
        first
    };
    let first = if ignores_case {
        first.to_ascii_lowercase()
    } else {
        first
    };
    let same = |one: &[u8]| {
        if ignores_case {
            one.eq_ignore_ascii_case(rest)
        } else {
            one == rest
        }
    };
    let (mut at, mut line, mut counted) = (0, 1, 0);
    while found.len() < most {
        let Some(next) = text[at..]
            .iter()
            .position(|&byte| byte == first || byte == other)
        else {
            return;
        };
        let start = at + next;
        let end = start + words.len();
        if end > text.len() {
            return;
        }
        if !same(&text[start + 1..end]) {
            at = start + 1;
            continue;
        }
        line += text[counted..start]
            .iter()
            .filter(|&&byte| byte == b'\n')
            .count();
        counted = start;
        let from = text[..start]
            .iter()
            .rposition(|&byte| byte == b'\n')
            .map_or(0, |at| at + 1);
        let to = text[start..]
            .iter()
            .position(|&byte| byte == b'\n')
            .map_or(text.len(), |at| start + at);
        found.push(Hit {
            file,
            line,
            column: units(&text[from..start]),
            text: String::from_utf8_lossy(&text[from..to.min(from + LINE)]).into_owned(),
        });
        at = end;
    }
}
/// UTF-8 のバイトが、JavaScript では何文字か。4 バイトの文字（絵文字など）は 2 つに数える。
fn units(text: &[u8]) -> usize {
    text.iter()
        .map(|byte| match byte {
            0x80..=0xbf => 0,
            0xf0.. => 2,
            _ => 1,
        })
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn all(text: &str, words: &str, ignores_case: bool) -> Vec<(usize, usize, String)> {
        let mut found = vec![];
        look(
            0,
            text.as_bytes(),
            words.as_bytes(),
            ignores_case,
            100,
            &mut found,
        );
        found
            .into_iter()
            .map(|one| (one.line, one.column, one.text))
            .collect()
    }

    #[test]
    fn it_finds_words_in_their_lines() {
        let text = "Milk\n🐄 milk, MILK\r\nメモ milky";
        assert_eq!(
            all(text, "milk", true),
            [
                (1, 0, "Milk".into()),
                (2, 3, "🐄 milk, MILK\r".into()),
                (2, 9, "🐄 milk, MILK\r".into()),
                (3, 3, "メモ milky".into())
            ]
        );
        assert_eq!(all(text, "milk", false).len(), 2);
        assert_eq!(all(text, "メモ", true), [(3, 0, "メモ milky".into())]);
        assert_eq!(all(text, "", true), []);
        assert_eq!(all("mil", "milk", true), []);
    }
}
