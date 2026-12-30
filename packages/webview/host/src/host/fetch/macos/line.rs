//! A session of the system for each server, kept for the next request.
use std::collections::VecDeque;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use objc2::rc::Retained;
use objc2_foundation::NSURLSession;

use super::{Told, session};
use crate::host::fetch::Exchange;

/// So many sessions that nobody uses are kept, with their connections, for the next request to the same server.
const IDLE: usize = 16;
/// Who wants to hear of what a session does now.
pub(super) type Now = Arc<Mutex<Option<Arc<Exchange>>>>;
pub(super) fn locked<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// A session for one request at a time.
pub(super) struct Line {
    /// Where it has been. The connection to there may be open still.
    pub(super) origin: String,
    pub(super) session: Retained<NSURLSession>,
    pub(super) now: Now,
}
fn idle() -> MutexGuard<'static, VecDeque<Line>> {
    static LINES: Mutex<VecDeque<Line>> = Mutex::new(VecDeque::new());
    locked(&LINES)
}
impl Line {
    pub(super) fn to(origin: String) -> Self {
        let mut idle = idle();
        let known = idle.iter().rposition(|line| line.origin == origin);
        if let Some(line) = known.and_then(|at| idle.remove(at)) {
            return line;
        }
        drop(idle);
        let now = Now::default();
        let session = session(Told {
            origin: origin.clone(),
            now: now.clone(),
        });
        Self {
            origin,
            session,
            now,
        }
    }
    /// The next request may have it.
    pub(super) fn rest(self) {
        let mut idle = idle();
        idle.push_back(self);
        let oldest = (idle.len() > IDLE).then(|| idle.pop_front()).flatten();
        drop(idle);
        if let Some(line) = oldest {
            // Without this it would stay for as long as the app runs
            line.session.finishTasksAndInvalidate();
        }
    }
}
