//! The app is opened, for the first time or again: with files, with links or by a notification.
use std::error::Error;
use std::path::{Path, PathBuf};

use tao::event_loop::EventLoopWindowTarget;
use tao::window::WindowId;

use super::{App, News, Shown};
use crate::app::launch;
use crate::app::launch::{Begin, Launch};
#[cfg(target_os = "macos")]
use crate::menus::dock;
#[cfg(target_os = "macos")]
use crate::menus::dock::come_forward;
#[cfg(windows)]
use crate::menus::jump_list::set;
#[cfg(unix)]
use crate::menus::recent;
use crate::names::Place;
#[cfg(windows)]
use crate::notices;

impl App {
    /// The app is opened, for the first time or again.
    pub fn launch(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        mut launch: Launch,
    ) -> Result<(), Box<dyn Error>> {
        #[cfg(windows)]
        if let Some(link) = &launch.notice {
            return self.pressed(events, notices::page_for(&self.folder, link));
        }
        let is_there = !self.windows.is_empty();
        if !is_there {
            // On a Mac it may have been about to end
            self.is_leaving = false;
            self.is_updating = false;
        }
        // The person only logs in, and it is open already
        if launch.is_hidden && is_there {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        if !launch.is_hidden {
            come_forward();
        }
        if self.signed_in(&mut launch)? && launch.is_plain() {
            return Ok(());
        }
        // Only once the app runs: a Mac does not take them before
        let _ = self.news.send_event(News::Used(launch.paths.clone()));
        let is_hidden = launch.is_hidden;
        let mut begins = self.begins(launch);
        if begins.is_empty() {
            let is_away = |one: &Shown| one.is_away || !one.window.is_visible();
            // The person looks for the window that was closed, and wants no other
            if self.windows.len() == 1 && self.windows.values().all(is_away) {
                self.show_all();
                return Ok(());
            }
            begins.push(Begin::at("/".into()));
        }
        for begin in begins {
            if self.about.reuses && is_there {
                self.hand_in(begin)?;
            } else {
                self.open(events, begin, None, is_hidden)?;
            }
        }
        Ok(())
    }

    /// The person clicks on the app in the Dock.
    #[cfg(target_os = "macos")]
    pub fn reopen(&mut self, events: &EventLoopWindowTarget<News>) -> Result<(), Box<dyn Error>> {
        // It was closed a moment ago, and only waits for its end
        if self.windows.is_empty() && !self.leaving.is_empty() {
            return self.launch(events, Launch::default());
        }
        self.show_all();
        Ok(())
    }

    /// The person pressed a notification of `notify()`. It stays in the window that shows the page already.
    pub fn pressed(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        page: Option<Place>,
    ) -> Result<(), Box<dyn Error>> {
        let Some(page) = page else {
            return if let Some(id) = self.used_last() {
                self.show(id);
                Ok(())
            } else {
                self.launch(events, Launch::default())
            };
        };
        let begin = Begin::at(page.as_ref().to_owned());
        let address = begin.address();
        let has_it = |shown: &Shown| shown.view.url().is_ok_and(|url| url == address);
        let there = self.windows.iter().find(|(_, shown)| has_it(shown));
        if let Some(id) = there.map(|(id, _)| *id) {
            self.show(id);
            Ok(())
        } else if self.about.reuses && !self.windows.is_empty() {
            self.hand_in(begin)
        } else {
            self.is_back_again();
            self.open(events, begin, None, false).map(drop)
        }
    }

    /// On a Mac it may have been about to end.
    pub(super) fn is_back_again(&mut self) {
        if self.windows.is_empty() {
            self.is_leaving = false;
            self.is_updating = false;
        }
        #[cfg(target_os = "macos")]
        come_forward();
    }

    pub(super) fn used_last(&self) -> Option<WindowId> {
        let front = self.front.filter(|id| self.windows.contains_key(id));
        front.or_else(|| self.windows.keys().next().copied())
    }

    /// The person finds these again beside the app, when it is one that opens files.
    pub(super) fn used(&self, paths: Vec<PathBuf>) {
        let there: Vec<_> = paths.into_iter().filter(|path| path.exists()).collect();
        // Neither whoever makes the app nor a test is such a person
        let is_real = self.about.dev.is_none() && !self.about.test;
        if is_real && !self.about.kinds.is_empty() && !there.is_empty() {
            #[cfg(windows)]
            self.write_jump_list(there);
            #[cfg(unix)]
            for path in &there {
                recent::add(path);
            }
        }
    }

    /// `opened` comes before what is in it already. Windows keeps it, and the app that `okeru-webview dev` opens is soon gone.
    #[cfg(windows)]
    pub fn write_jump_list(&self, opened: Vec<PathBuf>) {
        if self.about.dev.is_none() {
            set(&self.about, &self.texts, self.folder.clone(), opened);
        }
    }

    /// Each file and each link on its own, unless one window is to have all. Nothing when it is only the app itself.
    pub(super) fn begins(&self, launch: Launch) -> Vec<Begin> {
        let Launch {
            paths,
            links,
            open,
            menu,
            ..
        } = launch;
        let entry = menu.and_then(|menu| self.about.file_menu.get(menu));
        let page = entry.map_or_else(
            || open.filter(|open| self.about.has_page(open)),
            |entry| Some(entry.url.as_ref().to_owned()),
        );
        let page_for = |path: &Path| {
            let of_kind = || launch::page_for_file(&self.about.kinds, path);
            page.clone().unwrap_or_else(of_kind)
        };
        let mut all: Vec<Begin> = if self.about.reuses {
            let page = paths.first().map(|path| page_for(path));
            page.map(|page| Begin { page, paths }).into_iter().collect()
        } else {
            let one = |path: PathBuf| Begin {
                page: page_for(&path),
                paths: vec![path],
            };
            paths.into_iter().map(one).collect()
        };
        if all.is_empty() {
            all.extend(page.map(Begin::at));
        }
        let pages = links.iter();
        let pages = pages.filter_map(|link| launch::page_for_link(&self.about.links, link));
        all.extend(pages.map(Begin::at));
        all
    }

    /// The window that was used last gets it, and comes to the front.
    pub(super) fn hand_in(&mut self, begin: Begin) -> Result<(), Box<dyn Error>> {
        let Some(id) = self.used_last() else {
            return Ok(());
        };
        self.show(id);
        if let Some(shown) = self.windows.get(&id) {
            shown.host.launch(begin);
            // One that is still being loaded does not hear it, and asks by itself
            shown.view.evaluate_script("okeruLaunched()")?;
        }
        Ok(())
    }

    pub fn show_all(&mut self) {
        let all: Vec<_> = self.windows.keys().copied().collect();
        for id in all {
            self.show(id);
        }
    }

    pub(super) fn show(&mut self, id: WindowId) {
        if let Some(shown) = self.windows.get_mut(&id) {
            shown.is_away = false;
            #[cfg(target_os = "macos")]
            dock::show(true);
            shown.window.set_visible(true);
            shown.window.set_minimized(false);
            shown.window.set_focus();
        }
    }
}
