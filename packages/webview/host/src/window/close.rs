//! How windows close: by hand, with the app, or not after all.
use std::thread;
use std::time::{Duration, Instant};

use tao::window::WindowId;
#[cfg(target_os = "macos")]
use wry::{WebView, WebViewExtMacOS as _};

use super::{App, News, Shown, system};
use crate::host::Host;
use crate::menus::WhenClosed;
#[cfg(target_os = "macos")]
use crate::menus::dock::show;

/// How far the closing of a window has come. It is asked for again and again when a key is held, or when the page is slow.
pub(super) enum Closing {
    No,
    /// The page has not said yet whether it would lose something.
    PageIsAsked(Instant),
    PersonIsAsked,
}

/// A page that has not answered after this long will not do so any more.
pub(super) const SILENT: Duration = Duration::from_secs(3);
/// So long a web view stays after its window has closed. `WebKit` may hold it until what the page has drawn last has come. Were it the last
/// one to hold it, the view would end in the middle of that, and macOS 15 then reads what is no longer there: the whole app crashes, with
/// all its other windows (seen in about one of some hundred runs of `e2e/makers.ts`). `WebKit` mended the same for iOS in 7069e61f5. The
/// page goes on for as long, so it is not more than a moment. (To load `about:blank` instead does not end it: it then stayed for longer.)
///
/// The app does not end before that either. `WebKit` writes what the page put into `localStorage` to the disk half a second later
/// (`transactionDuration` in its `SQLiteStorageArea.cpp`), from a process that a Mac ends together with the app: it would be lost.
#[cfg(target_os = "macos")]
pub(super) const LINGERS: Duration = Duration::from_secs(1);

impl App {
    /// The person closes this window. That also has to work when the page hangs, so it is closed when the page is still silent.
    pub fn close_by_hand(&mut self, id: WindowId) {
        if self.close_site(id) {
            return;
        }
        if self.windows.len() == 1 && self.put_away(id) {
            return;
        }
        let closing = self.windows.get(&id).map(|shown| &shown.closing);
        if matches!(closing, Some(Closing::PageIsAsked(since)) if since.elapsed() > SILENT) {
            self.close(id);
        } else {
            self.ask_to_close(id);
        }
    }

    /// Whether the app goes on without its last window. One that is away already is closed for good: that is how the taskbar ends an app.
    pub(super) fn put_away(&mut self, id: WindowId) -> bool {
        let Some(shown) = self.windows.get_mut(&id).filter(|shown| !shown.is_away) else {
            return false;
        };
        match self.shared.when_closed() {
            WhenClosed::Quit if !self.shared.stays => return false,
            // Only a Mac has the app in its Dock without a window
            WhenClosed::Dock if !cfg!(target_os = "macos") => shown.window.set_minimized(true),
            WhenClosed::Quit | WhenClosed::Dock => shown.window.set_visible(false),
            WhenClosed::Tray => {
                shown.window.set_visible(false);
                #[cfg(target_os = "macos")]
                show(false);
            }
        }
        shown.is_away = true;
        true
    }

    /// The person is in this window again.
    pub fn is_back(&mut self, id: WindowId) {
        if self.sites.has(id) {
            return;
        }
        self.front = Some(id);
        #[cfg(target_os = "macos")]
        self.show_menu(Some(id));
        // The taskbar has a new button by then, if the window was hidden or is new
        #[cfg(windows)]
        self.show_marks();
        if let Some(shown) = self.windows.get_mut(&id) {
            shown.is_away = false;
        }
    }

    /// Asks the page first, and only once.
    pub(super) fn ask_to_close(&mut self, id: WindowId) {
        let Some(shown) = self.windows.get_mut(&id) else {
            return;
        };
        if !matches!(shown.closing, Closing::No) {
            return;
        }
        shown.closing = Closing::PageIsAsked(Instant::now());
        if shown.health.is_gone || shown.view.evaluate_script("okeruMayClose()").is_err() {
            self.close(id);
        }
    }

    /// The person wants it closed. The page may still keep something, but it does not hold up the window.
    pub(super) fn let_go(&mut self, id: WindowId) {
        let Some(shown) = self.windows.get_mut(&id) else {
            return;
        };
        shown.closing = Closing::PageIsAsked(Instant::now());
        if shown.health.is_gone || shown.view.evaluate_script("okeruLeave()").is_err() {
            return self.close(id);
        }
        let news = self.news.clone();
        thread::spawn(move || {
            thread::sleep(SILENT);
            let _ = news.send_event(News::Silent(id));
        });
    }

    pub(super) fn close_silent(&mut self, id: WindowId) {
        let closing = self.windows.get(&id).map(|shown| &shown.closing);
        if matches!(closing, Some(Closing::PageIsAsked(since)) if since.elapsed() >= SILENT) {
            self.close(id);
        }
    }

    /// The window does not close after all, and so neither does the app.
    pub(super) fn stay(&mut self, id: WindowId) {
        self.is_leaving = false;
        self.is_updating = false;
        if let Some(shown) = self.windows.get_mut(&id) {
            shown.closing = Closing::No;
        }
    }

    /// Asks the page of each window.
    pub(super) fn quit(&mut self) {
        // They close in any order
        for shown in self.windows.values() {
            self.keep_place(shown);
        }
        self.is_leaving = true;
        let all: Vec<_> = self.windows.keys().copied().collect();
        for id in all {
            self.ask_to_close(id);
        }
    }

    pub(super) fn close(&mut self, id: WindowId) {
        if let Some(shown) = self.windows.remove(&id) {
            self.forget(id, &shown.host);
            if !self.is_leaving {
                self.keep_place(&shown);
            }
            #[cfg(target_os = "macos")]
            self.linger(&shown.view);
        }
        // They are there for the page
        if self.windows.is_empty() {
            for id in self.sites.all() {
                self.close_site(id);
            }
        }
    }

    /// Whether it was one.
    pub(super) fn close_site(&mut self, id: WindowId) -> bool {
        let gone = self.sites.close(id);
        #[cfg(target_os = "macos")]
        if let Some(view) = &gone {
            self.linger(view);
        }
        gone.is_some()
    }

    /// What the app has kept for a window that is gone.
    pub(super) fn forget(&mut self, id: WindowId, host: &Host) {
        self.shared.forget(&id.into(), &self.news);
        host.mail.refuse();
        host.drafts.clear();
        self.hosts.remove(&id.into());
        if self.marks.forget(id) {
            self.show_marks();
        }
        self.tell_of_windows();
    }

    #[cfg(target_os = "macos")]
    pub(super) fn linger(&mut self, view: &WebView) {
        self.leaving.push_back(view.webview().into());
        let news = self.news.clone();
        thread::spawn(move || {
            thread::sleep(LINGERS);
            let _ = news.send_event(News::LetGo);
        });
    }

    /// What is in the window would be lost, so the person decides.
    pub(super) fn ask_to_leave(&mut self, id: WindowId) {
        // The question stands in the window
        let is_seen = |shown: &Shown| shown.window.is_visible() && !shown.window.is_minimized();
        if !self.windows.get(&id).is_some_and(is_seen) {
            self.show(id);
        }
        let Some(shown) = self.windows.get_mut(&id) else {
            return;
        };
        shown.closing = Closing::PersonIsAsked;
        let leaves = system::may_leave(&shown.window, &self.name, &self.language);
        let news = self.news.clone();
        system::wait(leaves, move |leaves| {
            let _ = news.send_event(if leaves {
                News::Close(id)
            } else {
                News::Stay(id)
            });
        });
    }
}
