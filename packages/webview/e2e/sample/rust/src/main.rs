//! A helper as somebody may write it, with every kind of thing that a function takes and gives.
use std::io::{Read, Write};
use std::thread::sleep;
use std::time::Duration;

use okeru::{Bytes, File, Page, Result, Stream};

#[okeru::value]
struct Note {
    text: String,
    long_name: Option<u64>,
    picture: Option<Bytes>,
}
#[okeru::value]
enum Step {
    Begun,
    Read { so_far: u32 },
}

/// From 1 to 8192.
#[okeru::value]
#[serde(try_from = "u32")]
struct Width(u32);
impl TryFrom<u32> for Width {
    type Error = String;
    fn try_from(width: u32) -> Result<Self, String> {
        match width {
            1..=8192 => Ok(Self(width)),
            _ => Err(format!("{width} is not from 1 to 8192")),
        }
    }
}
#[okeru::value]
struct Size {
    width: Width,
}
#[okeru::function]
fn widths(one: Width, size: Size) -> u32 {
    one.0 + size.width.0
}

/// Gives back what it was given.
/// With */ in it.
#[okeru::function]
fn echo(note: Note) -> Note {
    note
}
#[okeru::function]
fn say_nothing() {}
#[okeru::function]
fn sum(data: Bytes) -> u32 {
    data.iter()
        .fold(0, |sum, one| sum.wrapping_add((*one).into()))
}
#[okeru::function]
fn invert(data: Bytes) -> Bytes {
    let mut data = data.into_vec();
    for one in &mut data {
        *one = 255 - *one;
    }
    data.into()
}
#[okeru::function]
fn read(files: Vec<File>) -> Result<Vec<String>> {
    files
        .iter()
        .map(|file| Ok(std::fs::read_to_string(file)?))
        .collect()
}
#[okeru::function]
fn fail(why: String) -> Result<u32, String> {
    Err(why)
}
#[okeru::function]
#[expect(clippy::panic, reason = "the page is to hear of it")]
fn panics() {
    panic!("on purpose");
}
#[okeru::function]
#[expect(clippy::exit, reason = "the page is to hear of it")]
fn end() {
    std::process::exit(3);
}
#[okeru::function]
fn process() -> u32 {
    std::process::id()
}
/// Prints, and runs a program that would read what is for this one.
#[okeru::function]
#[expect(
    clippy::print_stdout,
    reason = "it must not break what goes to the page"
)]
fn print() -> Result<bool> {
    println!("this is no frame");
    let mut child = std::process::Command::new(std::env::current_exe()?);
    let child = child.env("OKERU_TELL_TYPES", "1").status()?;
    Ok(child.success())
}
/// As many bytes as the page reads.
#[okeru::function]
fn count_up(until: u64) -> Stream {
    Stream::new(move |into| {
        let mut at = 0;
        while at < until {
            let piece: Vec<u8> = (at..until.min(at + 100_000))
                .map(|n| n.to_le_bytes()[0])
                .collect();
            at += piece.len() as u64;
            into.write_all(&piece)?;
            SENT.store(at, std::sync::atomic::Ordering::SeqCst);
        }
        Ok(())
    })
}
#[okeru::value]
struct Counted {
    until: u64,
    all: Stream,
}
#[okeru::function]
fn count_inside(until: u64) -> Counted {
    let all = count_up(until);
    Counted { until, all }
}
static SENT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
#[okeru::function]
fn how_much() -> u64 {
    SENT.load(std::sync::atomic::Ordering::SeqCst)
}
#[okeru::function]
fn flip(data: Stream) -> Stream {
    Stream::new(move |into| {
        for piece in data {
            let piece: Vec<u8> = piece?.iter().map(|one| 255 - one).collect();
            into.send(piece.into())?;
        }
        Ok(())
    })
}
#[okeru::function]
fn length(mut data: Stream) -> Result<u64> {
    Ok(std::io::copy(&mut data, &mut std::io::sink())?)
}
#[okeru::function]
fn first(mut data: Stream) -> Result<Bytes> {
    let mut first = vec![0; 3];
    data.read_exact(&mut first)?;
    Ok(first.into())
}
#[okeru::function]
fn steps(count: u32, fails: bool) -> Stream<Step> {
    Stream::new(move |into| {
        into.send(Step::Begun)?;
        for so_far in 1..=count {
            into.send(Step::Read { so_far })?;
        }
        if fails {
            Err("it went wrong".into())
        } else {
            Ok(())
        }
    })
}
#[okeru::function]
fn wait(page: Page, time: u64) -> bool {
    for _ in 0..time / 10 {
        if page.is_stopped() {
            STOPPED.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            return false;
        }
        sleep(Duration::from_millis(10));
    }
    true
}
static STOPPED: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
#[okeru::function]
fn how_many_stopped() -> u64 {
    STOPPED.load(std::sync::atomic::Ordering::SeqCst)
}

/// The page has this one.
#[okeru::page]
fn shorten(note: Note, most: u32) -> Note;
#[okeru::page]
fn tell(text: String);
#[okeru::page]
fn load(name: String) -> Stream;

#[okeru::function]
fn shorten_twice(note: Note, page: Page) -> Result<Note> {
    let note = shorten(&page, note, 5)?;
    shorten(&page, note, 3)
}
/// Asks the page, and ends before it can answer.
#[okeru::function]
#[expect(clippy::exit, reason = "as in `end`")]
fn ask_and_end(page: Page) -> Result<Note> {
    std::thread::spawn(|| {
        sleep(Duration::from_millis(200));
        std::process::exit(3);
    });
    shorten(
        &page,
        Note {
            text: "before".into(),
            long_name: None,
            picture: None,
        },
        1,
    )
}
static STAYS: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// Goes on until the page is gone.
#[okeru::function]
fn stay(page: Page) -> Stream {
    STAYS.store(true, std::sync::atomic::Ordering::SeqCst);
    Stream::new(move |_| {
        while !page.is_stopped() {
            sleep(Duration::from_millis(10));
        }
        STAYS.store(false, std::sync::atomic::Ordering::SeqCst);
        Ok(())
    })
}
#[okeru::function]
fn stays() -> bool {
    STAYS.load(std::sync::atomic::Ordering::SeqCst)
}
/// Goes on after it has answered.
#[okeru::function]
fn tell_later(page: Page) {
    std::thread::spawn(move || {
        sleep(Duration::from_millis(100));
        for text in ["one", "two"] {
            if let Err(error) = tell(&page, text.into()) {
                eprintln!("{error}");
            }
        }
    });
}
#[okeru::function]
fn load_from_page(page: Page, name: String) -> Result<u64> {
    let mut data = load(&page, name)?;
    Ok(std::io::copy(&mut data, &mut std::io::sink())?)
}

fn main() {
    okeru::run();
}
