//! What comes in, piece by piece.
use std::collections::VecDeque;
use std::sync::{Arc, Condvar, Mutex, PoisonError};

use crate::Result;
use crate::bytes::Bytes;
use crate::pack::Arrived;
use crate::page::Link;
use crate::wire::{Head, Id, ROOM};

#[derive(Debug)]
pub(super) enum Chunk {
    Bytes(Vec<u8>),
    Value(Box<Arrived>, usize),
}
#[derive(Debug)]
pub(super) enum End {
    Good,
    Bad(String),
}
#[derive(Debug, Default)]
struct Queue {
    chunks: VecDeque<Chunk>,
    end: Option<End>,
}
/// What has come of a stream.
#[derive(Debug, Default)]
pub struct Arriving {
    queue: Mutex<Queue>,
    changed: Condvar,
}
impl Arriving {
    fn change(&self, change: impl FnOnce(&mut Queue)) {
        let mut queue = self.queue.lock().unwrap_or_else(PoisonError::into_inner);
        if queue.end.is_none() {
            change(&mut queue);
            self.changed.notify_all();
        }
    }
    pub fn bytes(&self, bytes: Vec<u8>) {
        self.change(|queue| queue.chunks.push_back(Chunk::Bytes(bytes)));
    }
    pub fn value(&self, value: Arrived, size: usize) {
        self.change(|queue| queue.chunks.push_back(Chunk::Value(Box::new(value), size)));
    }
    pub fn end(&self, error: Option<String>) {
        self.change(|queue| queue.end = Some(error.map_or(End::Good, End::Bad)));
    }
    pub(super) fn next(&self) -> Option<Result<Chunk>> {
        let queue = self.queue.lock().unwrap_or_else(PoisonError::into_inner);
        let mut queue = self
            .changed
            .wait_while(queue, |queue| {
                queue.chunks.is_empty() && queue.end.is_none()
            })
            .unwrap_or_else(PoisonError::into_inner);
        if let Some(chunk) = queue.chunks.pop_front() {
            return Some(Ok(chunk));
        }
        // It is said once, and after that it is over
        match queue.end.replace(End::Good) {
            Some(End::Bad(error)) => Some(Err(error.into())),
            _ => None,
        }
    }
}
/// The end of a stream that is read here. When it goes, the page is told to send no more.
#[derive(Debug)]
pub struct Incoming {
    pub link: Arc<Link>,
    pub id: Id,
    pub arriving: Arc<Arriving>,
    /// What the page has not been told of yet.
    pub taken: usize,
}
impl Incoming {
    pub(super) fn next(&mut self) -> Option<Result<Chunk>> {
        let next = self.arriving.next()?;
        if let Ok(Chunk::Bytes(bytes)) = &next {
            self.took(bytes.len());
        } else if let Ok(Chunk::Value(_, size)) = &next {
            self.took(*size);
        }
        Some(next)
    }
    fn took(&mut self, bytes: usize) {
        self.taken += bytes;
        // Not for each bit
        if self.taken >= ROOM / 4 {
            let (id, bytes) = (self.id, std::mem::take(&mut self.taken));
            let _ = self.link.send(&Head::Taken { id, bytes }, &[]);
        }
    }
    pub fn whole(mut self, size: usize) -> Result<Bytes> {
        let mut all = Vec::with_capacity(size.min(ROOM));
        while let Some(chunk) = self.next() {
            match chunk? {
                Chunk::Bytes(bytes) => all.extend(bytes),
                Chunk::Value(..) => return Err("bytes were to come here".into()),
            }
        }
        if all.len() == size {
            Ok(all.into())
        } else {
            Err("the page has not sent all of it".into())
        }
    }
}
impl Drop for Incoming {
    fn drop(&mut self) {
        if self.link.read(self.id) {
            let _ = self.link.send(&Head::Cancel { id: self.id }, &[]);
        }
    }
}
