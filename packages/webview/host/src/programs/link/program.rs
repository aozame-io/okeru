//! The program at the other end: it is begun, read and written to.
use std::io::{BufReader, Error, Read, Write};
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::time::SystemTime;
use std::{io, thread};

use super::parts::{FIRST, LONGEST_HEAD, first};
use super::{LinkNumber, Links, MOST_HELD, locked};
use crate::programs::helper;

pub(super) struct Running {
    pub(super) number: u64,
    /// When its program was written, while the app is being made.
    pub(super) written: Option<SystemTime>,
    pub(super) frames: Sender<Vec<u8>>,
    /// The bytes of the frames that it has not read yet.
    pub(super) unread: Arc<AtomicUsize>,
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

impl Links {
    pub(super) fn written(&self) -> Option<SystemTime> {
        self.path.metadata().and_then(|about| about.modified()).ok()
    }

    pub(super) fn begin(self: &Arc<Self>) -> io::Result<Running> {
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
        let own = Arc::clone(self);
        let left = Arc::clone(&unread);
        thread::spawn(move || {
            if write_all(&taken, input, &left).is_err() {
                own.ended(number);
            }
        });
        let own = Arc::clone(self);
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
