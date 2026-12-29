//! Pasting into the app that the person used before this one. The page can neither press another key nor learn anything of that app: it
//! gets back only whether the keys for pasting were sent. What it wanted to paste is in the clipboard either way.
use crate::names::Pasted;
use crate::window::News;
use std::time::Duration;
use tao::event_loop::EventLoopProxy;
use wry::RequestAsyncResponder;

#[cfg(target_os = "linux")]
#[path = "paste/linux.rs"]
mod own;
#[cfg(target_os = "macos")]
#[path = "paste/macos.rs"]
mod own;
#[cfg(windows)]
#[path = "paste/windows.rs"]
mod own;
pub use own::Others;

/// So often, and with so long in between, it is looked whether the other app is in front.
const TRIES: u8 = 60;
const BETWEEN: Duration = Duration::from_millis(25);
/// So often in a row it has to be: the system says so a little before the app has the keys.
const SURE: u8 = 3;

/// How far it has come. The first thread is never held up: the other app may be asking it for the clipboard.
pub struct Pasting {
    left: u8,
    seen: u8,
    responder: RequestAsyncResponder,
}

/// Puts the text into the clipboard and goes to the other app. Without a text, what is in the clipboard already is pasted.
pub fn begin(
    others: Option<&Others>,
    text: Option<&Pasted>,
    responder: RequestAsyncResponder,
    news: &EventLoopProxy<News>,
) {
    if let Some(text) = text {
        crate::clipboard::write(text.as_ref());
    }
    if others.is_some_and(|others| others.may() && others.go()) {
        let pasting = Pasting {
            left: TRIES,
            seen: 0,
            responder,
        };
        later(pasting, news);
    } else {
        say(responder, false);
    }
}
pub fn go_on(others: Option<&Others>, mut pasting: Pasting, news: &EventLoopProxy<News>) {
    let Some(others) = others.filter(|_| pasting.left > 0) else {
        return say(pasting.responder, false);
    };
    pasting.seen = if others.is_there() {
        pasting.seen + 1
    } else {
        0
    };
    if pasting.seen == SURE {
        return say(pasting.responder, others.press());
    }
    pasting.left -= 1;
    later(pasting, news);
}
fn later(pasting: Pasting, news: &EventLoopProxy<News>) {
    let news = news.clone();
    std::thread::spawn(move || {
        std::thread::sleep(BETWEEN);
        let _ = news.send_event(News::Pasting(pasting));
    });
}
fn say(responder: RequestAsyncResponder, is_done: bool) {
    responder.respond(crate::asked::json(&is_done));
}
