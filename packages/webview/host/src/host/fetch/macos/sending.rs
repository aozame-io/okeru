//! What is sent in pieces: the system takes it from a stream.
use std::ptr::NonNull;
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use objc2::rc::Retained;
use objc2_foundation::{NSInputStream, NSOutputStream, NSStream};

use super::{Now, locked};
use crate::host::fetch::{Exchange, taken};

/// It takes what is to be sent from a stream. This one ends where another one is written to.
pub(super) fn stream_from(
    exchange: Arc<Exchange>,
    now: Now,
) -> Result<Retained<NSInputStream>, String> {
    const ROOM: usize = 1024 * 1024;
    let (mut from, mut into) = (None, None);
    NSStream::getBoundStreamsWithBufferSize_inputStream_outputStream(
        ROOM,
        Some(&mut from),
        Some(&mut into),
    );
    let (Some(from), Some(into)) = (from, into) else {
        return Err("there is no way to send it in pieces".into());
    };
    let into = Writing(into);
    thread::spawn(move || {
        let into = into;
        into.0.open();
        while let Some((piece, reply)) = pollster::block_on(exchange.piece()) {
            if !into.write(&piece, &exchange) {
                break;
            }
            taken(reply);
        }
        // Closed now, it would be a proper end, and the server would take what it has for all of it
        let is_there = || {
            let now = locked(&now);
            now.as_ref().is_some_and(|one| Arc::ptr_eq(one, &exchange))
        };
        while exchange.is_over() && is_there() {
            thread::sleep(Duration::from_millis(10));
        }
        into.0.close();
    });
    Ok(from)
}

struct Writing(Retained<NSOutputStream>);
// SAFETY: it goes to the one thread that uses it from then on.
unsafe impl Send for Writing {}
impl Writing {
    /// Looks before it writes: to write waits, also when nobody reads any more.
    fn write(&self, piece: &[u8], exchange: &Exchange) -> bool {
        let mut left = piece;
        while !left.is_empty() {
            if exchange.is_over() {
                return false;
            }
            if !self.0.hasSpaceAvailable() {
                thread::sleep(Duration::from_millis(2));
                continue;
            }
            // SAFETY: there are as many bytes as is said, and they are only read.
            let written = unsafe {
                self.0
                    .write_maxLength(NonNull::from(left).cast::<u8>(), left.len())
            };
            let written = usize::try_from(written).ok().filter(|written| *written > 0);
            let Some(rest) = written.and_then(|written| left.get(written..)) else {
                return false;
            };
            left = rest;
        }
        true
    }
}
