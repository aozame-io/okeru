//! Asks as the page does, and waits for what it gets.
use std::sync::mpsc::{Receiver, channel};
use std::time::Duration;

use crate::host::fetch::*;

/// What the page gets, once it gets it.
pub(super) fn asked(ask: impl FnOnce(Reply)) -> Receiver<Answer> {
    let (give, take) = channel();
    ask(Reply(Some(Box::new(move |answer| {
        let _ = give.send(answer);
    }))));
    take
}

pub(super) fn now(ask: impl FnOnce(Reply)) -> (u16, Vec<u8>) {
    let answer = asked(ask).recv_timeout(Duration::from_secs(20)).unwrap();
    (answer.status().as_u16(), answer.into_body().into_owned())
}

pub(super) fn ask(fetches: &Arc<Fetches>, asked: Asked, body: &[u8], reply: Reply) {
    let about = r#"{"id":"io.example.app","name":"a","version":"1.0.0","allow":[],"kinds":[],"links":[],"reuses":false}"#;
    let about = Arc::new(serde_json::from_str(about).unwrap());
    let give = Box::new(move |answer| reply.give(answer));
    fetches.answer(asked, body, &about, give);
}

pub(super) fn head(fetches: &Arc<Fetches>, number: FetchNumber, reply: Reply) {
    ask(fetches, Asked::Head(number), b"", reply);
}

pub(super) fn more(fetches: &Arc<Fetches>, number: FetchNumber, reply: Reply) {
    ask(fetches, Asked::More(number), b"", reply);
}
