//! Pasting into the app that the person used before this one. The page can neither press another key nor learn anything of that app: it
//! gets back only whether the keys for pasting were sent. What it wanted to paste is in the clipboard either way.
use std::time::Duration;

use tao::event_loop::EventLoopProxy;
use wry::RequestAsyncResponder;

use crate::names::Pasted;
use crate::window::News;

#[cfg(target_os = "linux")]
#[path = "paste/linux.rs"]
mod own;
#[cfg(target_os = "macos")]
#[path = "paste/macos.rs"]
mod own;
#[cfg(windows)]
#[path = "paste/windows.rs"]
mod own;
use own::{Others, Target};

/// So often, and with so long in between, it is looked whether the other app is in front.
const TRIES: u8 = 60;
const BETWEEN: Duration = Duration::from_millis(25);
/// So often in a row it has to be: the system says so a little before the app has the keys.
const SURE: u8 = 3;
/// After so many the desktop is asked once more. The window of this app may have come to the front only after the first time: when the page
/// shows it and pastes at once, the two go to the desktop on ways of their own, and either can be the first.
#[cfg(target_os = "linux")]
const AGAIN: u8 = 20;

/// What is in front, as seen from where the text is to go.
#[derive(Clone, Copy)]
enum Front {
    /// The app that was in front at the beginning, and it can have the keys.
    Target,
    /// Not yet.
    Neither,
    /// The person has gone somewhere else, and what was meant for one app is not for another.
    Other,
}
#[derive(Debug, Eq, PartialEq)]
enum Next {
    Look,
    Press,
    End,
}
struct Wait {
    left: u8,
    seen: u8,
}
impl Wait {
    const fn new() -> Self {
        Self {
            left: TRIES,
            seen: 0,
        }
    }
    fn next(&mut self, front: Front) -> Next {
        self.seen = match front {
            Front::Target => self.seen + 1,
            Front::Neither => 0,
            Front::Other => return Next::End,
        };
        if self.seen == SURE {
            return Next::Press;
        }
        self.left -= 1;
        if self.left == 0 {
            Next::End
        } else {
            Next::Look
        }
    }
}

/// One that is on its way. The first thread is never held up: the other app may be asking it for the clipboard.
struct Pasting {
    to: Target,
    wait: Wait,
    responder: RequestAsyncResponder,
}

/// On the first thread, as the systems want it.
pub struct Paster {
    /// Nothing where nobody knows which app is in front, and in an app that does not paste.
    others: Option<Others>,
    now: Option<Pasting>,
}
impl Paster {
    pub fn new(is_allowed: bool) -> Self {
        Self {
            others: is_allowed.then(Others::new).flatten(),
            now: None,
        }
    }
    /// Puts the text into the clipboard and goes to the other app. Without a text, what is in the clipboard already is pasted. While one is on
    /// its way there is no second one, which would change what the first one pastes.
    pub fn begin(
        &mut self,
        text: Option<&Pasted>,
        copy: impl FnOnce(&str) -> bool,
        responder: RequestAsyncResponder,
        news: &EventLoopProxy<News>,
    ) {
        // What was in the clipboard before may be a password
        if self.now.is_some() || !text.is_none_or(|text| copy(&plain(text.as_ref()))) {
            return say(responder, false);
        }
        let others = self.others.as_ref().filter(|others| others.may());
        let Some(to) = others.and_then(Others::go) else {
            return say(responder, false);
        };
        self.now = Some(Pasting {
            to,
            wait: Wait::new(),
            responder,
        });
        later(news);
    }
    pub fn go_on(&mut self, news: &EventLoopProxy<News>) {
        let (Some(others), Some(mut now)) = (&self.others, self.now.take()) else {
            return;
        };
        let front = others.front(now.to);
        match now.wait.next(front) {
            Next::Look => {
                #[cfg(target_os = "linux")]
                if matches!(front, Front::Neither) && now.wait.left.is_multiple_of(AGAIN) {
                    others.again(now.to);
                }
                self.now = Some(now);
                later(news);
            }
            Next::Press => say(now.responder, others.press()),
            Next::End => say(now.responder, false),
        }
    }
    /// Whether the system lets the app do it.
    pub fn may(&self) -> bool {
        self.others.as_ref().is_some_and(Others::may)
    }
    /// The same, and the person is shown where to allow it.
    pub fn ask(&self) -> bool {
        self.others.as_ref().is_some_and(Others::ask)
    }
}

/// Only what is written. A terminal takes some of the others as orders, and one of them says that what is pasted ends there: what comes after
/// it would be as if the person had written it.
fn plain(text: &str) -> String {
    let text = text.replace("\r\n", "\n").replace('\r', "\n");
    let is_plain = |letter: &char| !letter.is_control() || matches!(letter, '\n' | '\t');
    let text: String = text.chars().filter(is_plain).collect();
    // As the apps of Windows have it
    if cfg!(windows) {
        text.replace('\n', "\r\n")
    } else {
        text
    }
}
fn later(news: &EventLoopProxy<News>) {
    let news = news.clone();
    std::thread::spawn(move || {
        std::thread::sleep(BETWEEN);
        let _ = news.send_event(News::Pasting);
    });
}
fn say(responder: RequestAsyncResponder, is_done: bool) {
    responder.respond(crate::host::answer::json(&is_done));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_are_pressed_once_the_app_is_surely_in_front() {
        let mut wait = Wait::new();
        let seen = [Front::Neither, Front::Target, Front::Target, Front::Neither];
        assert!(seen.iter().all(|front| wait.next(*front) == Next::Look));
        assert_eq!(wait.next(Front::Target), Next::Look);
        assert_eq!(wait.next(Front::Target), Next::Look);
        assert_eq!(wait.next(Front::Target), Next::Press);
    }

    #[test]
    fn another_app_never_gets_it() {
        let mut wait = Wait::new();
        assert_eq!(wait.next(Front::Target), Next::Look);
        assert_eq!(wait.next(Front::Target), Next::Look);
        assert_eq!(wait.next(Front::Other), Next::End);
    }

    #[test]
    fn it_does_not_wait_for_ever() {
        let mut wait = Wait::new();
        assert!((1..TRIES).all(|_| wait.next(Front::Neither) == Next::Look));
        assert_eq!(wait.next(Front::Neither), Next::End);
    }

    #[test]
    fn a_terminal_gets_no_orders() {
        let line = if cfg!(windows) { "\r\n" } else { "\n" };
        assert_eq!(
            plain("a\u{1b}[201~b\u{9b}\0\u{7f}\tc\r\nd\ne\rf"),
            format!("a[201~b\tc{line}d{line}e{line}f")
        );
        assert_eq!(plain("定型文 🎉"), "定型文 🎉");
    }
}
