//! The Rust of a page, which speaks with the Rust of the helper (`../rust`) without any TypeScript in between.
use std::cell::RefCell;
use std::future;

use okeru::{Bytes, File, Result, Stream};
use wasm_bindgen::prelude::*;

#[okeru::value]
#[derive(Clone, Debug, PartialEq)]
struct Note {
    text: String,
    long_name: Option<u64>,
    picture: Option<Bytes>,
}

#[okeru::value]
#[derive(Debug, PartialEq)]
enum Step {
    Begun,
    Read { so_far: u32 },
}

#[okeru::value]
struct Given {
    file: File,
}

#[okeru::helper]
fn echo(note: Note) -> Note;

#[okeru::helper]
fn say_nothing();

#[okeru::helper]
fn invert(data: Bytes) -> Bytes;

#[okeru::helper]
fn read(files: Vec<File>) -> Vec<String>;

#[okeru::helper]
fn fail(why: String) -> u32;

#[okeru::helper]
fn flip(data: Stream) -> Stream;

#[okeru::helper]
fn count_up(until: u64) -> Stream;

#[okeru::helper]
fn length(data: Stream) -> u64;

#[okeru::helper]
fn steps(count: u32, fails: bool) -> Stream<Step>;

#[okeru::helper]
fn wait(time: u64) -> bool;

#[okeru::helper]
fn how_many_stopped() -> u64;

#[okeru::helper]
fn shorten_twice(note: Note) -> Note;

#[okeru::helper]
fn tell_later();

#[okeru::helper]
fn load_from_page(name: String) -> u64;

#[okeru::helper]
fn end();

#[okeru::function]
#[expect(clippy::panic, reason = "the helper is to hear of it")]
async fn shorten(mut note: Note, most: u32) -> Result<Note> {
    // It asks the helper while that waits for it
    say_nothing().await?;
    match note.text.as_str() {
        "refuse" => return Err("not today".into()),
        "panic" => panic!("on purpose"),
        _ => note.text.truncate(most as usize),
    }
    Ok(note)
}

thread_local! {
    static TOLD: RefCell<Vec<String>> = const { RefCell::new(vec![]) };
}

#[okeru::function]
fn tell(text: String) {
    TOLD.with_borrow_mut(|told| told.push(text));
}

#[okeru::function]
fn load(name: String) -> Stream {
    Stream::new(async move |into| {
        for _ in 0..1000 {
            into.send(name.as_bytes().into()).await?;
        }
        Ok(())
    })
}

fn note(text: &str) -> Note {
    Note {
        text: text.into(),
        long_name: Some(1 << 40),
        picture: Some(vec![1, 2].into()),
    }
}

async fn all_of(mut stream: Stream) -> Result<Vec<u8>> {
    let mut all = vec![];
    while let Some(piece) = stream.next().await {
        all.extend(piece?.into_vec());
    }
    Ok(all)
}

/// What it says when it fails.
fn why<T>(done: Result<T>) -> String {
    done.err()
        .map_or_else(|| "it did not fail".into(), |error| error.to_string())
}

async fn values(files: Vec<JsValue>) -> Result<String> {
    // Other data cannot name a value of this page
    let outside =
        serde_json::from_str::<Given>(r#"{"file":["1fc430ca-5b7f-4295-92de-33cf2b145d38",1024]}"#);
    assert!(outside.is_err_and(|error| error.to_string().contains("only the helper")));
    let own = Given {
        file: File::from(JsValue::TRUE),
    };
    assert!(serde_json::to_string(&own).err().is_some());
    assert_eq!(
        echo(note("牛乳 \"\u{2028}")).await?,
        note("牛乳 \"\u{2028}")
    );
    let bytes: Vec<u8> = (0..5_000_000_u32).map(|one| one.to_le_bytes()[0]).collect();
    let back = invert(bytes.clone().into()).await?;
    assert!(
        back.iter()
            .zip(&bytes)
            .all(|(one, other)| *one == 255 - other)
    );
    assert_eq!(back.len(), bytes.len());
    assert_eq!(why(fail("no".into()).await), "no");
    Ok(read(files.into_iter().map(File::from).collect())
        .await?
        .join(","))
}

async fn streams() -> Result<String> {
    let bytes: Vec<u8> = vec![7; 300_000];
    let own = bytes.clone();
    let there = Stream::new(async move |into| {
        for piece in own.chunks(100_000) {
            into.send(piece.into()).await?;
        }
        Ok(())
    });
    assert!(
        all_of(flip(there).await?)
            .await?
            .iter()
            .all(|one| *one == 248)
    );
    assert_eq!(all_of(count_up(3_000_000).await?).await?.len(), 3_000_000);
    let broken = Stream::new(async |into| {
        into.send(vec![1].into()).await?;
        Err("it broke".into())
    });
    assert_eq!(why(length(broken).await), "it broke");
    // Nobody reads the rest of it
    let mut few = count_up(1 << 30).await?;
    assert!(few.next().await.is_some());
    drop(few);
    let mut steps = steps(1, true).await?;
    let mut said = vec![];
    while let Some(step) = steps.next().await {
        said.push(format!("{step:?}"));
    }
    Ok(said.join(" "))
}

async fn stopped() -> Result<String> {
    let before = how_many_stopped().await?;
    // The first one that is done lets the other one go
    let mut long = Box::pin(wait(20_000));
    let mut short = Box::pin(wait(50));
    future::poll_fn(|context| {
        let _ = long.as_mut().poll(context);
        short.as_mut().poll(context)
    })
    .await?;
    drop(long);
    wait(200).await?;
    Ok((how_many_stopped().await? - before).to_string())
}

async fn asked() -> Result<String> {
    let short = shorten_twice(note("123456789")).await?;
    assert_eq!(short, note("123"));
    let refused = shorten_twice(note("refuse")).await;
    assert_eq!(why(refused), "not today");
    assert_eq!(load_from_page("abc".into()).await?, 3000);
    tell_later().await?;
    while TOLD.with_borrow(Vec::len) < 2 {
        wait(10).await?;
    }
    Ok(TOLD.take().join(","))
}

/// What `rustPage.ts` calls.
#[wasm_bindgen]
pub async fn try_it(what: String, files: Vec<JsValue>) -> String {
    let done = match what.as_str() {
        "values" => values(files).await,
        "streams" => streams().await,
        "stopped" => stopped().await,
        "asked" => asked().await,
        "ends" => end().await.map(|()| "it went on".into()),
        // The page has no more Rust after this
        _ => shorten_twice(note("panic")).await.map(|note| note.text),
    };
    done.unwrap_or_else(|error| format!("Error: {error}"))
}
