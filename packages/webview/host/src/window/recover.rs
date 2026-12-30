//! The page runs in a process of its own. When that crashes, the page is loaded anew, and only that of the one window. When it only
//! hangs, the person is asked: to load it anew would lose what is not saved.
use std::error::Error;
use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tao::event_loop::EventLoopProxy;
use tao::window::WindowId;
use wry::WebView;

use super::{ADDRESS, App, Closing, News, Shown, is_own};
use crate::app::log;
use crate::window::system;

/// Why the page was loaded anew, as it is told to the page.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Why {
    Crashed,
    Frozen,
}
/// It is for the page that comes next, and not for one after that, such as when the person reloads.
#[derive(Default)]
pub struct Reloaded(Mutex<(Option<Why>, Option<Why>)>);
impl Reloaded {
    fn next(&self, why: Why) {
        self.0.lock().unwrap_or_else(PoisonError::into_inner).0 = Some(why);
    }
    pub fn page_begins(&self) {
        let mut both = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        both.1 = both.0.take();
    }
    pub fn why(&self) -> Option<Why> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner).1
    }
}

/// A page that crashes this often in so long would do so for ever.
const MOST: usize = 3;
const WITHIN: Duration = Duration::from_mins(5);
/// How long a page is left alone before it is looked at again.
const LOOKS_EVERY: Duration = Duration::from_secs(5);
/// How often a page has to be silent before the person is asked. More than once: when the computer was asleep, or the window itself was
/// busy, what the page has answered may still be on the way.
const LOOKS: u8 = 2;
/// The same after the person has chosen to wait.
const LOOKS_LATER: u8 = 6;
/// A Mac does not say that a page hangs, so the one in front is asked now and then.
#[cfg(target_os = "macos")]
const BEAT: Duration = Duration::from_secs(10);

/// How the page of a window is.
#[derive(Default)]
pub struct Health {
    crashes: Vec<Instant>,
    /// It has not answered yet: how often it is still looked at before the person is asked.
    silent: Option<u8>,
    /// Which turn of looking it is. One that began before the page was loaded anew says nothing.
    turn: u32,
    /// The person has the question on the screen.
    is_asked: bool,
    /// It crashed too often, and nothing is in the window.
    pub is_gone: bool,
}
#[derive(Debug, Eq, PartialEq)]
enum Look {
    Nothing,
    Again,
    Ask,
}
impl Health {
    /// Whether it is worth to load the page anew.
    fn crashed(&mut self, now: Instant) -> bool {
        self.crashes
            .retain(|before| now.duration_since(*before) < WITHIN);
        self.crashes.push(now);
        self.begin();
        self.crashes.len() < MOST
    }
    /// Another page is there.
    fn begin(&mut self) {
        self.silent = None;
        self.turn = self.turn.wrapping_add(1);
    }
    /// The turn that begins, if none goes on.
    fn suspect(&mut self) -> Option<u32> {
        if self.silent.is_some() || self.is_asked || self.is_gone {
            return None;
        }
        Some(self.wait(LOOKS))
    }
    fn wait(&mut self, looks: u8) -> u32 {
        self.begin();
        self.silent = Some(looks);
        self.turn
    }
    /// `stands`: it is silent because it waits for the person, such as for the answer to `confirm`.
    fn look(&mut self, turn: u32, stands: bool) -> Look {
        match self.silent {
            Some(_) if turn != self.turn => Look::Nothing,
            Some(_) if stands => Look::Again,
            Some(left) if left > 1 => {
                self.silent = Some(left - 1);
                Look::Again
            }
            Some(_) => {
                self.is_asked = true;
                Look::Ask
            }
            None => Look::Nothing,
        }
    }
}

/// A question, and what its two buttons say.
type Words = [&'static str; 3];
struct Questions {
    frozen: Words,
    gone: Words,
}
/// The simple questions of Windows have only their own buttons, Yes and No, so there the text has to say what they do.
#[cfg(windows)]
fn questions(language: &str) -> Questions {
    let texts = match language.get(..2) {
        Some("ja") => [
            "アプリが応答していません。このまま待ちますか？\n\n「いいえ」を選ぶと再読み込みします。保存していない変更は失われます。",
            "アプリが何度も停止したため、再読み込みを中止しました。もう一度開きますか？\n\n「いいえ」を選ぶとウィンドウを閉じます。",
        ],
        Some("zh") => [
            "应用没有响应。要继续等待吗？\n\n选择“否”将重新加载，未保存的更改将会丢失。",
            "应用多次停止运行，已不再重新加载。要重新打开吗？\n\n选择“否”将关闭窗口。",
        ],
        _ => [
            "The app is not responding. Do you want to wait?\n\nIf you choose No, it is reloaded, and changes that are not saved will be lost.",
            "The app has stopped several times, so it was not reloaded. Do you want to open it again?\n\nIf you choose No, the window closes.",
        ],
    };
    let [frozen, gone] = texts.map(|text| [text, "", ""]);
    Questions { frozen, gone }
}
#[cfg(not(windows))]
fn questions(language: &str) -> Questions {
    let [frozen, gone] = match language.get(..2) {
        Some("ja") => [
            [
                "アプリが応答していません。再読み込みすると、保存していない変更は失われます。",
                "待つ",
                "再読み込み",
            ],
            [
                "アプリが何度も停止したため、再読み込みを中止しました。",
                "もう一度開く",
                "閉じる",
            ],
        ],
        Some("zh") => [
            [
                "应用没有响应。重新加载后，未保存的更改将会丢失。",
                "等待",
                "重新加载",
            ],
            ["应用多次停止运行，已不再重新加载。", "重新打开", "关闭"],
        ],
        _ => [
            [
                "The app is not responding. If you reload it, changes that are not saved will be lost.",
                "Wait",
                "Reload",
            ],
            [
                "The app has stopped several times, so it was not reloaded.",
                "Open Again",
                "Close",
            ],
        ],
    };
    Questions { frozen, gone }
}
/// The system says when the process of the page has ended or hangs.
#[cfg(target_os = "linux")]
pub fn watch(view: &WebView, id: WindowId, news: &EventLoopProxy<News>) {
    use webkit2gtk::{WebProcessTerminationReason, WebViewExt};
    use wry::WebViewExtUnix;
    let view = view.webview();
    let tells = news.clone();
    view.connect_web_process_terminated(move |_, why| {
        // `App::renew` has ended it by the API
        if why != WebProcessTerminationReason::TerminatedByApi {
            let _ = tells.send_event(News::Crashed(id, false));
        }
    });
    let tells = news.clone();
    view.connect_is_web_process_responsive_notify(move |view| {
        if !view.is_web_process_responsive() {
            let _ = tells.send_event(News::Suspect(id));
        }
    });
}
#[cfg(windows)]
pub fn watch(view: &WebView, id: WindowId, news: &EventLoopProxy<News>) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE,
    };
    use webview2_com::ProcessFailedEventHandler;
    use wry::WebViewExtWindows;
    let news = news.clone();
    let handler = ProcessFailedEventHandler::create(Box::new(move |_, failed| {
        let Some(failed) = failed else {
            return Ok(());
        };
        let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
        // SAFETY: it writes into what is there.
        unsafe { failed.ProcessFailedKind(&raw mut kind)? };
        let what = match kind {
            COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED => News::Crashed(id, true),
            COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED => News::Crashed(id, false),
            COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE => News::Suspect(id),
            // Edge begins the others anew by itself
            _ => return Ok(()),
        };
        let _ = news.send_event(what);
        Ok(())
    }));
    let mut token = 0;
    // SAFETY: the web view is there, and keeps the handler.
    if let Err(error) = unsafe { view.webview().add_ProcessFailed(&handler, &raw mut token) } {
        log::failed(&error);
    }
}
/// Only `App::beat` finds out that a page hangs. That it has ended is said to what makes the web view.
#[cfg(target_os = "macos")]
pub fn beat(news: EventLoopProxy<News>) {
    thread::spawn(move || {
        while news.send_event(News::Beat).is_ok() {
            thread::sleep(BEAT);
        }
    });
}

/// It answers once it does something again.
fn call(view: &WebView, id: WindowId, news: &EventLoopProxy<News>) {
    let news = news.clone();
    let _ = view.evaluate_script_with_callback("1", move |_| {
        let _ = news.send_event(News::Alive(id));
    });
}
fn look_later(id: WindowId, turn: u32, news: &EventLoopProxy<News>) {
    let news = news.clone();
    thread::spawn(move || {
        thread::sleep(LOOKS_EVERY);
        let _ = news.send_event(News::Look(id, turn));
    });
}

impl App {
    pub(super) fn hear_of_health(&mut self, news: &News) -> Result<(), Box<dyn Error>> {
        match *news {
            News::Crashed(id, whole) => self.crashed(id, whole)?,
            News::OpenAgain(id) => self.open_again(id)?,
            #[cfg(target_os = "macos")]
            News::Beat => self.beat(),
            #[cfg(not(target_os = "macos"))]
            News::Suspect(id) => self.suspect(id),
            News::Alive(id) => self.alive(id),
            News::Look(id, turn) => self.look(id, turn),
            News::Unfreeze(id, reloads) => self.unfreeze(id, reloads)?,
            // `App::hear` has done it
            _ => {}
        }
        Ok(())
    }
    /// `whole`: not only the page, but all that the web view is made of.
    fn crashed(&mut self, id: WindowId, whole: bool) -> Result<(), Box<dyn Error>> {
        let Some(shown) = self.windows.get_mut(&id) else {
            return Ok(());
        };
        if shown.health.is_gone {
            return Ok(());
        }
        eprintln!("okeru-webview: the page has crashed");
        let what = if whole { "all of the web view" } else { "" };
        log::note("The page crashed", what);
        // It cannot say any more whether it would lose something
        if matches!(shown.closing, Closing::PageIsAsked(_)) {
            self.close(id);
            return Ok(());
        }
        if !shown.health.crashed(Instant::now()) {
            shown.health.is_gone = true;
            self.ask_to_open_again(id);
        } else if whole {
            self.renew(id, Why::Crashed)?;
        } else {
            shown.host.reloaded.next(Why::Crashed);
            shown.view.reload()?;
        }
        Ok(())
    }
    /// Another web view in the same window. The process of one that hangs ends with it, which to reload would not do everywhere.
    fn renew(&mut self, id: WindowId, why: Why) -> Result<(), Box<dyn Error>> {
        let Some(shown) = self.windows.remove(&id) else {
            return Ok(());
        };
        let Shown {
            kind,
            number,
            window,
            #[cfg(not(windows))]
            finder,
            view,
            host,
            closing,
            is_away,
            menu,
            popup,
            #[cfg(windows)]
            unseen,
            mut health,
        } = shown;
        let address = view.url().ok().filter(|address| is_own(address));
        let address = address.unwrap_or_else(|| ADDRESS.to_owned());
        // The new one has the same name, so the old one has to go first
        #[cfg(target_os = "macos")]
        self.linger(&view);
        // One that hangs would stay for a while after its view
        #[cfg(target_os = "linux")]
        {
            use webkit2gtk::WebViewExt;
            use wry::WebViewExtUnix;
            view.webview().terminate_web_process();
        }
        #[cfg(not(windows))]
        drop(finder);
        drop(view);
        health.begin();
        host.reloaded.next(why);
        #[cfg_attr(
            not(windows),
            expect(unused_mut, reason = "only Windows tries it again")
        )]
        let mut view = self.view(&window, &host, &address);
        // What Edge keeps may still be held by the process that ends
        #[cfg(windows)]
        for _ in 0..5 {
            if view.is_ok() {
                break;
            }
            thread::sleep(Duration::from_millis(500));
            view = self.view(&window, &host, &address);
        }
        let view = match view {
            Ok(view) => view,
            Err(error) => {
                self.forget(id, &host);
                return Err(error);
            }
        };
        #[cfg(windows)]
        crate::window::find::watch(&view);
        let shown = Shown {
            kind,
            number,
            window,
            #[cfg(not(windows))]
            finder: None,
            view,
            host,
            closing,
            is_away,
            menu,
            popup,
            #[cfg(windows)]
            unseen,
            health,
        };
        self.windows.insert(id, shown);
        Ok(())
    }

    /// The page may hang, or only be busy for a moment.
    fn suspect(&mut self, id: WindowId) {
        // Whoever makes the app may have stopped it in the inspector
        if self.about.dev.is_some() {
            return;
        }
        let Some(shown) = self.windows.get_mut(&id) else {
            return;
        };
        if let Some(turn) = shown.health.suspect() {
            call(&shown.view, id, &self.news);
            look_later(id, turn, &self.news);
        }
    }
    #[cfg(target_os = "macos")]
    fn beat(&mut self) {
        let mut all = self.windows.iter();
        let front = all.find(|(_, shown)| shown.window.is_focused());
        if let Some(id) = front.map(|(id, _)| *id) {
            self.suspect(id);
        }
    }
    fn alive(&mut self, id: WindowId) {
        if let Some(shown) = self.windows.get_mut(&id) {
            shown.health.silent = None;
        }
    }
    fn look(&mut self, id: WindowId, turn: u32) {
        let Some(shown) = self.windows.get_mut(&id) else {
            return;
        };
        match shown.health.look(turn, shown.host.stands.is_there()) {
            Look::Nothing => {}
            Look::Again => {
                // While the first page loads, a question to it may be lost
                call(&shown.view, id, &self.news);
                look_later(id, turn, &self.news);
            }
            Look::Ask => {
                log::note("The page did not answer, and the person was asked", "");
                let [text, wait, reload] = questions(&self.language).frozen;
                let said = system::ask(&shown.window, &self.name, text, [wait, reload]);
                let news = self.news.clone();
                system::wait(said, move |said| {
                    let _ = news.send_event(News::Unfreeze(id, said == Some(false)));
                });
            }
        }
    }
    fn unfreeze(&mut self, id: WindowId, reloads: bool) -> Result<(), Box<dyn Error>> {
        let Some(shown) = self.windows.get_mut(&id) else {
            return Ok(());
        };
        shown.health.is_asked = false;
        // It has come back while the person was asked, so nothing has to be lost
        if shown.health.silent.is_none() {
            return Ok(());
        }
        if reloads {
            log::note("The person chose to load the page anew", "");
            // Only the page that goes was asked whether the window may close
            if matches!(shown.closing, Closing::PageIsAsked(_)) {
                self.stay(id);
            }
            return self.renew(id, Why::Frozen);
        }
        let turn = shown.health.wait(LOOKS_LATER);
        look_later(id, turn, &self.news);
        Ok(())
    }

    fn ask_to_open_again(&mut self, id: WindowId) {
        // The question stands in the window
        self.show(id);
        let Some(shown) = self.windows.get(&id) else {
            return;
        };
        let [text, open, close] = questions(&self.language).gone;
        let said = system::ask(&shown.window, &self.name, text, [open, close]);
        let news = self.news.clone();
        system::wait(said, move |said| {
            let _ = news.send_event(if said == Some(true) {
                News::OpenAgain(id)
            } else {
                News::Close(id)
            });
        });
    }
    fn open_again(&mut self, id: WindowId) -> Result<(), Box<dyn Error>> {
        if let Some(shown) = self.windows.get_mut(&id) {
            shown.health = Health::default();
        }
        self.renew(id, Why::Crashed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_that_crashes_again_and_again_is_left_alone() {
        let mut health = Health::default();
        let now = Instant::now();
        assert!(health.crashed(now));
        assert!(health.crashed(now + WITHIN / 2));
        assert!(!health.crashed(now + WITHIN / 2));
        // Long after the others
        assert!(health.crashed(now + WITHIN * 2));
    }

    #[test]
    fn the_person_is_asked_only_when_the_page_stays_silent() {
        let mut health = Health::default();
        let turn = health.suspect().unwrap();
        assert_eq!(health.suspect(), None);
        assert_eq!(health.look(turn, true), Look::Again);
        assert_eq!(health.look(turn, true), Look::Again);
        assert_eq!(health.look(turn, false), Look::Again);
        assert_eq!(health.look(turn, false), Look::Ask);
        assert_eq!(health.suspect(), None);

        let mut health = Health::default();
        let turn = health.suspect().unwrap();
        health.silent = None;
        assert_eq!(health.look(turn, false), Look::Nothing);
        let next = health.suspect().unwrap();
        assert_eq!(health.look(turn, false), Look::Nothing);
        assert_eq!(health.look(next, false), Look::Again);
    }

    #[test]
    fn only_the_next_page_is_told_why() {
        let reloaded = Reloaded::default();
        reloaded.page_begins();
        assert_eq!(reloaded.why(), None);
        reloaded.next(Why::Frozen);
        assert_eq!(reloaded.why(), None);
        reloaded.page_begins();
        assert_eq!(reloaded.why(), Some(Why::Frozen));
        assert_eq!(reloaded.why(), Some(Why::Frozen));
        reloaded.page_begins();
        assert_eq!(reloaded.why(), None);
    }
}
