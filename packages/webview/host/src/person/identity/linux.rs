//! Linux has no such question for every app: polkit wants a file that only an administrator puts in, and fprintd knows only fingers.
use super::{Reason, Verdict, Window};

pub fn can() -> bool {
    false
}

pub fn verify(_: &Window, _: &Reason, then: impl FnOnce(Verdict) + Send + 'static) {
    then(Verdict::Unavailable);
}
