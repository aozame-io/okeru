//! ファイルの中身をバイトのまま覚えておき、言葉のある場所を探す。JavaScript とは、メモリーの場所と数だけでやり取りする。
//! 1 つの Worker に 1 つずつ動くので、同時に 2 か所から触られることは無い。
use std::cell::RefCell;

/// 見つけた場所。`src/search/worker.ts` が、この順に u32 で読む（WASM の usize は 32 ビット）。
#[repr(C)]
struct Found {
    file: usize,
    /// 1 から数える。
    line: usize,
    /// 行の頭から、JavaScript の文字数（UTF-16）で。
    column: usize,
    /// 行の中身が、ファイルの何バイト目からどこまでか。
    from: usize,
    to: usize,
}

#[derive(Default)]
struct Search {
    files: Vec<Option<Vec<u8>>>,
    words: Vec<u8>,
    found: Vec<Found>,
}
thread_local! {
    static SEARCH: RefCell<Search> = RefCell::default();
}
fn with<T>(task: impl FnOnce(&mut Search) -> T) -> T {
    SEARCH.with_borrow_mut(task)
}

/// ファイルの場所を空けて返す。呼んだ側が、そこに中身を書く。
#[unsafe(no_mangle)]
pub extern "C" fn put(file: u32, length: usize) -> *mut u8 {
    with(|search| {
        let at = file as usize;
        if search.files.len() <= at {
            search.files.resize_with(at + 1, || None);
        }
        search.files[at].insert(vec![0; length]).as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn forget(file: u32) {
    with(|search| {
        if let Some(one) = search.files.get_mut(file as usize) {
            *one = None;
        }
    });
}
/// 探す言葉（UTF-8）の場所を空けて返す。
#[unsafe(no_mangle)]
pub extern "C" fn words(length: usize) -> *mut u8 {
    with(|search| {
        search.words = vec![0; length];
        search.words.as_mut_ptr()
    })
}
/// `most` か所まで探して、見つけた数を返す。大文字と小文字は、英字だけ同じと見ることができる。
#[unsafe(no_mangle)]
pub extern "C" fn find(ignores_case: bool, most: usize) -> usize {
    with(|search| {
        let Search {
            files,
            words,
            found,
        } = search;
        found.clear();
        for (file, text) in files.iter().enumerate() {
            if let Some(text) = text {
                look(file, text, words, ignores_case, most, found);
            }
        }
        found.len()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn found() -> *const u8 {
    with(|search| search.found.as_ptr().cast())
}
#[unsafe(no_mangle)]
pub extern "C" fn text(file: u32) -> *const u8 {
    with(|search| match search.files.get(file as usize) {
        Some(Some(text)) => text.as_ptr(),
        _ => std::ptr::null(),
    })
}

#[expect(
    clippy::naive_bytecount,
    reason = "数えるのは見つけた場所の間だけ。クレートを足すほどではない"
)]
fn look(
    file: usize,
    text: &[u8],
    words: &[u8],
    ignores_case: bool,
    most: usize,
    found: &mut Vec<Found>,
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
        found.push(Found {
            file,
            line,
            column: units(&text[from..start]),
            from,
            to,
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
        let line = |one: &Found| text[one.from..one.to].to_owned();
        found
            .iter()
            .map(|one| (one.line, one.column, line(one)))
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
