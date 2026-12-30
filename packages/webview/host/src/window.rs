//! The windows of the app, each with a web view that fills it.
pub mod bounds;
pub mod find;
pub mod icon;
pub mod leaving;
pub mod placed;
#[cfg(not(target_os = "linux"))]
pub mod screen;
pub mod screens;
pub mod sites;
pub mod system;
pub mod title_bar;

use std::cell::OnceCell;
use std::collections::HashMap;
#[cfg(target_os = "macos")]
use std::collections::VecDeque;
use std::error::Error;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::mpsc::Sender;

use close::Closing;
#[cfg(not(windows))]
use find::Finder;
#[cfg(target_os = "macos")]
use objc2::rc::Retained;
#[cfg(target_os = "macos")]
use objc2::runtime::AnyObject;
use placed::Kind;
use recover::Health;
use sites::Sites;
use tao::event_loop::EventLoopProxy;
use tao::window::{Icon, Window, WindowId};
use wry::{WebContext, WebView};

use crate::app::about::About;
use crate::app::allowed::{self, Allowed};
use crate::app::update::Updates;
use crate::exchange::paste::Paster;
use crate::files::disk::{self, Disk};
use crate::host::page::Page;
use crate::host::{Host, Hosts};
#[cfg(target_os = "macos")]
use crate::menus;
use crate::menus::Shared;
use crate::menus::badge::Marks;
use crate::names::{AppName, WindowName};
#[cfg(windows)]
use crate::notices;
#[cfg(target_os = "macos")]
use crate::person::guide::Guide;
use crate::programs::helper::{self, Helper, Speaks};
use crate::programs::link::Links;
mod address;
mod begin;
mod between;
mod close;
mod hear;
mod menu;
mod news;
mod open;
pub mod recover;
mod serve;
pub use address::{ADDRESS, WRITTEN, is_own};
pub use between::Between;
pub use news::News;

struct Shown {
    kind: Kind,
    /// The windows are counted: one with a lower number was there before.
    number: u64,
    window: Window,
    /// Once the person has looked for something. It goes before the web view that it asks.
    #[cfg(not(windows))]
    finder: Option<Finder>,
    view: WebView,
    host: Arc<Host>,
    closing: Closing,
    /// It was put away instead of closed, and the person has not been back in it.
    is_away: bool,
    menu: Option<muda::Menu>,
    /// The one that was opened last in the page. What is chosen is told only after it has closed.
    popup: Option<muda::Menu>,
    #[cfg(windows)]
    unseen: Option<title_bar::windows::Both>,
    health: Health,
}
pub struct App {
    name: AppName,
    icon: Option<Icon>,
    beside: PathBuf,
    page: Arc<Page>,
    added: String,
    allowed: Arc<Allowed>,
    disk: Option<disk::Shared>,
    helper: Option<Arc<Helper>>,
    links: Option<Arc<Links>>,
    news: EventLoopProxy<News>,
    /// Where the web view keeps what the page stores.
    context: WebContext,
    language: String,
    hosts: Hosts,
    windows: HashMap<WindowId, Shown>,
    sites: Sites,
    /// The one that the person used last.
    front: Option<WindowId>,
    count: u64,
    /// Tells of what was sent and nobody has taken, once something has been sent.
    late: OnceCell<Sender<between::Late>>,
    /// All windows are to close, and where they are is kept already.
    is_leaving: bool,
    /// The web views of windows that have just closed.
    #[cfg(target_os = "macos")]
    leaving: VecDeque<Retained<AnyObject>>,
    /// Where the app stores things.
    folder: PathBuf,
    about: Arc<About>,
    updates: Option<Arc<Updates>>,
    /// The app is to open again as the newer version, once all windows have closed.
    is_updating: bool,
    /// `Slept` comes.
    hears_sleep: bool,
    shared: Shared,
    /// Where to paste. Nobody looks when the app does not paste.
    paster: Paster,
    marks: Marks,
    /// Beside the settings, until the person has allowed it.
    #[cfg(target_os = "macos")]
    guide: Option<Guide>,
    /// The one that is there while no window has asked for another.
    #[cfg(target_os = "macos")]
    menu: muda::Menu,
}

impl App {
    pub fn new(
        beside: &Path,
        about: About,
        page: Arc<Page>,
        added: String,
        news: EventLoopProxy<News>,
    ) -> Result<Self, Box<dyn Error>> {
        let folder = system::kept_in(&about.id)?;
        let about = Arc::new(about);
        #[cfg(target_os = "macos")]
        recover::beat(news.clone());
        let sites = Sites::new(&about, &folder, &news);
        Ok(Self {
            updates: Updates::new(&about, beside, &folder).map(Arc::new),
            is_updating: false,
            context: WebContext::new(Some(folder.clone())),
            language: system::language(),
            icon: icon::beside(beside),
            beside: beside.to_owned(),
            name: about.name.clone(),
            paster: Paster::new(about.allow.contains(&allowed::What::Paste)),
            page,
            added,
            disk: about
                .allow
                .contains(&allowed::What::Files)
                .then(|| Arc::new(Disk::new(about.files.clone(), beside, &folder))),
            allowed: Arc::new(Allowed::new(about.allow.clone())),
            helper: Helper::of(&about)?.map(Arc::new),
            links: (about.helper == Some(Speaks::Frames))
                .then(|| {
                    helper::beside().map(|path| {
                        Arc::new(Links::new(path, about.dev.is_some(), about.error_log))
                    })
                })
                .transpose()?,
            news,
            hosts: Hosts::default(),
            windows: HashMap::new(),
            sites,
            front: None,
            count: 0,
            late: OnceCell::new(),
            is_leaving: false,
            #[cfg(target_os = "macos")]
            leaving: VecDeque::new(),
            folder,
            about,
            hears_sleep: false,
            shared: Shared::default(),
            marks: Marks::default(),
            #[cfg(target_os = "macos")]
            guide: None,
            #[cfg(target_os = "macos")]
            menu: menus::menu(&[], &WindowName::given(""))?,
        })
    }
    pub fn is_done(&self) -> bool {
        #[cfg(target_os = "macos")]
        if !self.leaving.is_empty() {
            return false;
        }
        self.windows.is_empty()
    }
    /// The app ends now. No window is there any more, so nobody loses anything by a newer version.
    pub fn leave(&mut self) {
        // Nobody could open what `okeru-webview dev` showed
        #[cfg(windows)]
        if self.about.dev.is_some() {
            notices::forget(&self.about.id);
        }
        if let Some(updates) = self.updates.take()
            && let Err(error) = updates.install(self.is_updating)
        {
            crate::app::log::failed(&error);
        }
    }
    fn named(&self, name: &WindowName) -> Option<WindowId> {
        let mut all = self.windows.keys().copied();
        all.find(|id| WindowName::from(*id) == *name)
    }
}
