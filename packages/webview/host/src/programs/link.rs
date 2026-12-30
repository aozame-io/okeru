//! Between the pages and a helper that is written with the crate `okeru` (`rust/`). Both speak in frames, in both directions, and the
//! window hands them on without a look at the values. It says which page a frame is from, and where the files are that the person has
//! given: a page can write neither.
//!
//! A page sends each frame on its own (`src/page/link.ts`), several at once, so they are put in order here. It asks for what comes the
//! other way, and gets all that is there. Who sends more than the other side takes has to wait there, so nothing piles up here.
use std::collections::{BTreeMap, HashMap, VecDeque};
use std::io::{self, BufReader, Error, Read, Write};
use std::path::PathBuf;
use std::str::FromStr;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::SystemTime;

use serde::{Deserialize, Serialize};
use wry::http::StatusCode;

use crate::files::{FileNumber, Files};
use crate::host::answer::{Answer, answer, failed};
use crate::programs::helper;

/// Of a page that is open. When it is loaded again, it is another one.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq, Serialize)]
pub struct LinkNumber(u32);
impl FromStr for LinkNumber {
    type Err = String;
    fn from_str(text: &str) -> Result<Self, String> {
        text.parse().map(Self).map_err(|_| "no number".into())
    }
}
/// Which of the frames of a page it is.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub struct Turn(u32);
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Asked {
    /// The page has begun.
    Open,
    Send(LinkNumber, Turn),
    /// The same, and the answer is the next that there is for the page. A call is mostly answered with it.
    Call(LinkNumber, Turn),
    More(LinkNumber),
}
impl Asked {
    pub fn read(name: &str, number: &str) -> Result<Self, String> {
        match name {
            "linkopen" => Ok(Self::Open),
            "linkmore" => number.parse().map(Self::More),
            "linksend" | "linkcall" => {
                let (link, turn) = number.split_once('-').ok_or("no turn")?;
                let turn = Turn(turn.parse().map_err(|_| "no turn")?);
                let link = link.parse()?;
                Ok(match name {
                    "linkcall" => Self::Call(link, turn),
                    _ => Self::Send(link, turn),
                })
            }
            _ => Err(format!("{name} is not known")),
        }
    }
}

// ---- Frames, as `rust/src/wire.rs` and `src/page/link.ts` have them

/// Before the head: the page, and the lengths of the head and the body.
const FIRST: usize = 12;
/// No head is longer. It has no values in it, but the text of a mistake.
const LONGEST_HEAD: usize = 16 * 1024 * 1024;
/// What the page gets at once, unless a single frame is longer.
const MOST: usize = 4 * 1024 * 1024;
/// How many questions of the page wait here. Any more get an empty answer.
const WAITING: usize = 32;

/// How many bytes may wait here for one page, or because of it. One that hears nothing any more would fill the memory of all windows.
const MOST_HELD: usize = if cfg!(test) { 1 } else { 512 } * 1024 * 1024;

type Id = u32;
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "lowercase", deny_unknown_fields)]
enum Part<F> {
    Bytes(usize),
    Long {
        stream: Id,
        size: usize,
    },
    Stream(Id),
    /// From the page the number of one that it was given, and to the helper where that is.
    File(F),
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Packed<F> {
    json: usize,
    mark: String,
    #[serde(default = "Vec::new")]
    parts: Vec<Part<F>>,
}
/// Only what a page may say. That it is gone, the window says.
#[derive(Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
enum Head<F> {
    Call {
        id: Id,
        name: String,
        packed: Packed<F>,
    },
    Answer {
        id: Id,
        packed: Packed<F>,
    },
    Fail {
        id: Id,
        error: String,
    },
    Stop {
        id: Id,
    },
    Data {
        id: Id,
        #[serde(default = "nothing", skip_serializing_if = "Option::is_none")]
        packed: Option<Packed<F>>,
    },
    End {
        id: Id,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },
    Taken {
        id: Id,
        bytes: usize,
    },
    Cancel {
        id: Id,
    },
}
fn nothing<T>() -> Option<T> {
    None
}
impl Packed<FileNumber> {
    fn found(self, files: &Files) -> io::Result<Packed<String>> {
        let parts = self.parts.into_iter().map(|part| {
            Ok(match part {
                Part::Bytes(size) => Part::Bytes(size),
                Part::Long { stream, size } => Part::Long { stream, size },
                Part::Stream(id) => Part::Stream(id),
                Part::File(number) => Part::File(files.usual_path(number)?),
            })
        });
        Ok(Packed {
            json: self.json,
            mark: self.mark,
            parts: parts.collect::<io::Result<_>>()?,
        })
    }
}
impl Head<FileNumber> {
    /// The person has chosen these files, or the maker of the app has said that the page may use them.
    fn found(self, files: &Files) -> io::Result<Head<String>> {
        Ok(match self {
            Self::Call { id, name, packed } => Head::Call {
                id,
                name,
                packed: packed.found(files)?,
            },
            Self::Answer { id, packed } => Head::Answer {
                id,
                packed: packed.found(files)?,
            },
            Self::Data { id, packed } => Head::Data {
                id,
                packed: packed.map(|packed| packed.found(files)).transpose()?,
            },
            Self::Fail { id, error } => Head::Fail { id, error },
            Self::Stop { id } => Head::Stop { id },
            Self::End { id, error } => Head::End { id, error },
            Self::Taken { id, bytes } => Head::Taken { id, bytes },
            Self::Cancel { id } => Head::Cancel { id },
        })
    }
}
/// The page, and the lengths of what follows.
fn first(frame: &[u8]) -> Option<(u32, usize, usize)> {
    let number = |at: usize| {
        let bytes = frame.get(at..at + 4)?;
        Some(u32::from_le_bytes(bytes.try_into().ok()?))
    };
    let length = |at| usize::try_from(number(at)?).ok();
    Some((number(0)?, length(4)?, length(8)?))
}
fn framed(link: LinkNumber, head: &impl Serialize, body: &[u8]) -> io::Result<Vec<u8>> {
    let head = serde_json::to_vec(head)?;
    let long = |length: usize| u32::try_from(length).map_err(Error::other);
    let mut frame = Vec::with_capacity(FIRST + head.len() + body.len());
    frame.extend(link.0.to_le_bytes());
    frame.extend(long(head.len())?.to_le_bytes());
    frame.extend(long(body.len())?.to_le_bytes());
    frame.extend(head);
    frame.extend(body);
    Ok(frame)
}
/// A frame of the page as the helper gets it. Nothing of what the page has written stays but what a page may say.
pub fn checked(link: LinkNumber, frame: &[u8], files: &Files) -> io::Result<Vec<u8>> {
    let wrong = |why: &str| Error::new(io::ErrorKind::InvalidInput, why.to_owned());
    let (_, head, body) = first(frame).ok_or_else(|| wrong("this is no frame"))?;
    let rest = frame
        .get(FIRST..)
        .ok_or_else(|| wrong("this is no frame"))?;
    if head.checked_add(body) != Some(rest.len()) {
        return Err(wrong("the frame is not as long as it says"));
    }
    let (head, body) = rest.split_at(head);
    let head: Head<FileNumber> =
        serde_json::from_slice(head).map_err(|error| wrong(&error.to_string()))?;
    framed(link, &head.found(files)?, body)
}

// ---- The pages

/// What takes the answer to the page.
pub type Give = Box<dyn FnOnce(Answer) + Send>;
/// The page is told that all it has sent up to this turn is lost.
#[derive(Serialize)]
#[serde(tag = "kind", rename = "ended")]
struct Ended {
    until: u32,
    why: String,
}
#[derive(Serialize)]
#[serde(tag = "kind", rename = "gone")]
struct Gone {}

#[derive(Default)]
struct Link {
    /// The next frame that is to go to the helper.
    next: u32,
    /// Those that came before their turn. Nothing stands for one that was refused.
    early: BTreeMap<u32, Option<Vec<u8>>>,
    /// What the page has not asked for yet.
    waits: VecDeque<Vec<u8>>,
    /// How many frames there were for the page. Several questions are open at once, so the page has to put the answers in order.
    count: u32,
    /// The page has asked, and nothing was there. Those that came with a call are used up first, so that one stays for what comes later.
    called: VecDeque<Give>,
    asked: VecDeque<Give>,
    /// The bytes in `early` and `waits`.
    held: usize,
    /// The helper that has heard of this page, and the last turn that it got.
    told: Option<(u64, u32)>,
    is_closed: bool,
}
impl Link {
    fn hand(&mut self) {
        while !self.waits.is_empty()
            && let Some(give) = self.called.pop_front().or_else(|| self.asked.pop_front())
        {
            let mut all = self.waits.pop_front().unwrap_or_default();
            while let Some(next) = self.waits.front()
                && all.len() + next.len() <= MOST
            {
                all.extend(next);
                self.waits.pop_front();
            }
            self.held -= all.len();
            give(bytes(all));
        }
    }
    fn wait(&mut self, give: Give, is_call: bool) {
        let all = if is_call {
            &mut self.called
        } else {
            &mut self.asked
        };
        all.push_back(give);
        if all.len() > WAITING
            && let Some(give) = all.pop_front()
        {
            give(bytes(vec![]));
        }
        self.hand();
    }
    /// What the page has sent up to this turn gets no answer.
    fn end(&mut self, number: LinkNumber, until: u32, why: &Error) {
        let why = why.to_string();
        if let Ok(frame) = framed(number, &Ended { until, why }, &[]) {
            self.push(frame);
        }
    }
    fn push(&mut self, mut frame: Vec<u8>) {
        if !self.is_closed {
            // The page knows which one it is
            if let Some(first) = frame.first_chunk_mut() {
                *first = self.count.to_le_bytes();
            }
            self.count = self.count.wrapping_add(1);
            self.held += frame.len();
            self.waits.push_back(frame);
            self.hand();
        }
    }
}
fn bytes(body: Vec<u8>) -> Answer {
    answer(StatusCode::OK, "application/octet-stream", body)
}
fn locked<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}
/// The page begins anew when it hears this.
pub fn closed() -> Answer {
    answer(
        StatusCode::GONE,
        "text/plain",
        b"this page was closed".into(),
    )
}

struct Running {
    number: u64,
    /// When its program was written, while the app is being made.
    written: Option<SystemTime>,
    frames: Sender<Vec<u8>>,
    /// The bytes of the frames that it has not read yet.
    unread: Arc<AtomicUsize>,
}
#[derive(Default)]
struct All {
    last: u32,
    links: HashMap<LinkNumber, Arc<Mutex<Link>>>,
}
/// The helper, and the pages of all windows. It begins when a page needs it first, and stays.
///
/// Whoever holds a [`Link`] may take `running`, and never the other way round.
pub struct Links {
    path: PathBuf,
    begun: Mutex<u64>,
    running: Mutex<Option<Running>>,
    all: Mutex<All>,
    /// The program may be replaced while the app is open (`src/renew.ts`).
    is_dev: bool,
    /// Whether it is written down why the helper ends.
    is_logged: bool,
}
impl Links {
    pub fn new(path: PathBuf, is_dev: bool, is_logged: bool) -> Self {
        Self {
            path,
            is_dev,
            is_logged,
            begun: Mutex::default(),
            running: Mutex::default(),
            all: Mutex::default(),
        }
    }
    fn link(&self, number: LinkNumber) -> Option<Arc<Mutex<Link>>> {
        locked(&self.all).links.get(&number).cloned()
    }
    /// For a page that has just begun.
    pub fn open(&self) -> LinkNumber {
        let mut all = locked(&self.all);
        all.last += 1;
        let number = LinkNumber(all.last);
        all.links.insert(number, Arc::default());
        number
    }
    /// The page is gone. What the helper does for it, it may leave.
    pub fn close(&self, number: LinkNumber) {
        let Some(link) = locked(&self.all).links.remove(&number) else {
            return;
        };
        let mut link = locked(&link);
        link.is_closed = true;
        link.waits.clear();
        link.early.clear();
        let asked = std::mem::take(&mut link.asked);
        let called = std::mem::take(&mut link.called);
        for give in asked.into_iter().chain(called) {
            give(closed());
        }
        let running = locked(&self.running);
        if let (Some(running), Some((told, _))) = (&*running, link.told)
            && running.number == told
            && let Ok(frame) = framed(number, &Gone {}, &[])
        {
            // When it has ended, it needs no word of this
            running.unread.fetch_add(frame.len(), Ordering::Relaxed);
            let _ = running.frames.send(frame);
        }
    }
    pub fn more(&self, number: LinkNumber, give: Give) {
        let Some(link) = self.link(number) else {
            return give(closed());
        };
        let mut link = locked(&link);
        if link.is_closed {
            return give(closed());
        }
        link.wait(give, false);
    }
    pub fn send(
        self: &Arc<Self>,
        number: LinkNumber,
        Turn(turn): Turn,
        frame: io::Result<Vec<u8>>,
        is_call: bool,
        give: Give,
    ) {
        let Some(link) = self.link(number) else {
            return give(closed());
        };
        // The others after a wrong one still have their turn
        let (frame, wrong) = match frame {
            Ok(frame) => (Some(frame), None),
            Err(error) => (None, Some(error)),
        };
        let mut link = locked(&link);
        if self.is_full() {
            drop(link);
            self.close(number);
            return give(closed());
        }
        if link.is_closed || turn < link.next || link.early.contains_key(&turn) {
            return give(closed());
        }
        link.held += FIRST + frame.as_ref().map_or(0, Vec::len);
        link.early.insert(turn, frame);
        while let Some(frame) = {
            let next = link.next;
            link.early.remove(&next)
        } {
            let turn = link.next;
            link.next += 1;
            link.held -= FIRST + frame.as_ref().map_or(0, Vec::len);
            if let Some(frame) = frame
                && let Err(error) = self.hand(number, &mut link, turn, frame)
            {
                // It may not be the one that was asked with this
                link.end(number, turn, &error);
            }
        }
        match wrong {
            Some(error) => give(failed(&error)),
            None if is_call => link.wait(give, true),
            None => give(bytes(vec![])),
        }
        if link.held > MOST_HELD {
            drop(link);
            self.close(number);
        }
    }
    fn hand(
        self: &Arc<Self>,
        number: LinkNumber,
        link: &mut Link,
        turn: u32,
        frame: Vec<u8>,
    ) -> io::Result<()> {
        let mut running = locked(&self.running);
        if self.is_dev
            && running
                .as_ref()
                .is_some_and(|one| self.written().is_some_and(|now| one.written != Some(now)))
        {
            // Its input ends with this, and the new one begins
            *running = None;
        }
        let one = match &mut *running {
            Some(one) => one,
            none => none.insert(self.begin()?),
        };
        if let Some((told, until)) = link.told
            && told != one.number
        {
            // `ended` is about to say it. The page is to hear it before anything of the new one
            link.end(number, until, &helper::ended());
        }
        link.told = Some((one.number, turn));
        // When nobody takes it any more, `ended` tells the page
        one.unread.fetch_add(frame.len(), Ordering::Relaxed);
        let _ = one.frames.send(frame);
        Ok(())
    }
    /// It has not read for so long that no page may give it more.
    fn is_full(&self) -> bool {
        locked(&self.running)
            .as_ref()
            .is_some_and(|one| one.unread.load(Ordering::Relaxed) > MOST_HELD)
    }
    fn written(&self) -> Option<SystemTime> {
        self.path.metadata().and_then(|about| about.modified()).ok()
    }
    fn begin(self: &Arc<Self>) -> io::Result<Running> {
        let written = self.is_dev.then(|| self.written()).flatten();
        let (mut program, input, output) = helper::begin(&self.path, self.is_logged)?;
        let number = {
            let mut begun = locked(&self.begun);
            *begun += 1;
            *begun
        };
        let (frames, taken) = channel();
        // On a thread of its own: one that does not read must not hold up the pages
        let unread = Arc::new(AtomicUsize::default());
        let own = self.clone();
        let left = unread.clone();
        thread::spawn(move || {
            if write_all(&taken, input, &left).is_err() {
                own.ended(number);
            }
        });
        let own = self.clone();
        thread::spawn(move || {
            if let Err(error) = own.read_all(number, BufReader::with_capacity(64 * 1024, output)) {
                eprintln!("okeru-webview: what the helper says is not understood: {error}");
                program.kill();
            }
            own.ended(number);
            program.wait();
        });
        Ok(Running {
            number,
            written,
            frames,
            unread,
        })
    }
    /// No answer of this one will come any more. The next frame of any page begins another.
    fn ended(&self, number: u64) {
        {
            let mut running = locked(&self.running);
            if running.as_ref().is_some_and(|one| one.number == number) {
                *running = None;
            }
        }
        let links: Vec<_> = locked(&self.all).links.clone().into_iter().collect();
        for (page, link) in links {
            let mut link = locked(&link);
            if let Some((told, until)) = link.told
                && told == number
            {
                link.told = None;
                link.end(page, until, &helper::ended());
            }
        }
    }
    fn read_all(&self, number: u64, mut from: impl Read) -> io::Result<()> {
        loop {
            let mut frame = vec![0; FIRST];
            match from.read_exact(&mut frame) {
                Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(()),
                read => read?,
            }
            let Some((page, head, body)) = first(&frame) else {
                return Ok(());
            };
            if head > LONGEST_HEAD {
                return Err(Error::other("this is no frame"));
            }
            let length = head + body;
            // Only as much as comes, whatever it says
            if (&mut from).take(length as u64).read_to_end(&mut frame)? < length {
                return Ok(());
            }
            let page = LinkNumber(page);
            let Some(link) = self.link(page) else {
                continue;
            };
            let mut link = locked(&link);
            // The page may speak with the next one already, and would take this for an answer of that
            if link.told.is_none_or(|(told, _)| told != number) {
                continue;
            }
            link.push(frame);
            let is_too_much = link.held > MOST_HELD;
            drop(link);
            if is_too_much {
                self.close(page);
            }
        }
    }
}
/// Its input ends with this, and by that it knows that it is to end.
fn write_all(
    frames: &Receiver<Vec<u8>>,
    mut into: impl Write,
    unread: &AtomicUsize,
) -> io::Result<()> {
    frames.iter().try_for_each(|frame| {
        into.write_all(&frame)?;
        unread.fetch_sub(frame.len(), Ordering::Relaxed);
        Ok(())
    })
}
/// For a window: the page that it shows now.
#[derive(Default)]
pub struct Linked(Mutex<Option<LinkNumber>>);
impl Linked {
    /// The page before is gone.
    pub fn open(&self, links: &Links) -> LinkNumber {
        let number = links.open();
        let before = locked(&self.0).replace(number);
        if let Some(before) = before {
            links.close(before);
        }
        number
    }
    pub fn close(&self, links: &Links) {
        let number = locked(&self.0).take();
        if let Some(number) = number {
            links.close(number);
        }
    }
    /// A page says which one it is, and may be wrong.
    pub fn is(&self, number: LinkNumber) -> bool {
        *locked(&self.0) == Some(number)
    }
}

#[cfg(test)]
#[cfg(unix)]
mod tests;
