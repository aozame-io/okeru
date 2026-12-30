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

mod address;
mod begin;
mod between;
mod close;
mod hear;
mod language;
mod menu;
mod news;
mod open;
pub mod recover;
mod serve;
mod signing;

use std::cell::OnceCell;
use std::collections::HashMap;
#[cfg(target_os = "macos")]
use std::collections::VecDeque;
use std::error::Error;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::mpsc::Sender;

pub use address::{ADDRESS, WRITTEN, is_own};
pub use between::Between;
use close::Closing;
#[cfg(unix)]
use find::Finder;
pub use news::News;
#[cfg(target_os = "macos")]
use objc2::rc::Retained;
#[cfg(target_os = "macos")]
use objc2::runtime::AnyObject;
use placed::Kind;
use recover::Health;
use signing::Signing;
use sites::Sites;
use tao::event_loop::EventLoopProxy;
use tao::window::{Icon, Window, WindowId};
use wry::{WebContext, WebView};

use crate::app::about::About;
use crate::app::allowed;
use crate::app::allowed::Allowed;
use crate::app::log::failed;
use crate::app::texts::Texts;
use crate::app::update::Updates;
use crate::exchange::paste::Paster;
use crate::files::disk;
use crate::files::disk::Disk;
use crate::host::page::Page;
use crate::host::{Host, Hosts};
#[cfg(target_os = "macos")]
use crate::menus;
use crate::menus::badge::Marks;
use crate::menus::{Item, Shared, Tray};
use crate::names::{AppName, WindowName};
#[cfg(windows)]
use crate::notices;
#[cfg(target_os = "macos")]
use crate::person::guide::Guide;
use crate::programs::helper;
use crate::programs::helper::{Helper, Speaks};
use crate::programs::link::Links;

struct Shown {
    kind: Kind,
    /// The windows are counted: one with a lower number was there before.
    number: u64,
    window: Window,
    /// Once the person has looked for something. It goes before the web view that it asks.
    #[cfg(unix)]
    finder: Option<Finder>,
    view: WebView,
    host: Arc<Host>,
    closing: Closing,
    /// It was put away instead of closed, and the person has not been back in it.
    is_away: bool,
    menu: Option<muda::Menu>,
    /// What it was made of, to make it again in another language.
    lines: Vec<Item>,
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
    texts: Arc<Texts>,
    hosts: Hosts,
    windows: HashMap<WindowId, Shown>,
    sites: Sites,
    /// The one that the person used last.
    front: Option<WindowId>,
    signing: Option<Signing>,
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
    /// The picture beside the clock, as the page of this window wants it.
    tray: Option<(WindowId, Tray)>,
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
        texts: Texts,
        news: EventLoopProxy<News>,
    ) -> Result<Self, Box<dyn Error>> {
        let folder = system::kept_in(&about.id)?;
        let about = Arc::new(about);
        #[cfg(target_os = "macos")]
        recover::beat(news.clone());
        let sites = Sites::new(&about, &folder, &news);
        Ok(Self {
            name: about.name.clone(),
            icon: icon::beside(beside),
            beside: beside.to_owned(),
            page,
            added,
            allowed: Arc::new(Allowed::new(about.allow.clone())),
            disk: about
                .allow
                .contains(&allowed::What::Files)
                .then(|| Arc::new(Disk::new(about.files.clone(), beside, &folder))),
            helper: Helper::of(&about)?.map(Arc::new),
            links: (about.helper == Some(Speaks::Frames))
                .then(|| {
                    helper::beside().map(|path| {
                        Arc::new(Links::new(path, about.dev.is_some(), about.error_log))
                    })
                })
                .transpose()?,
            news,
            context: WebContext::new(Some(folder.clone())),
            hosts: Hosts::default(),
            windows: HashMap::new(),
            sites,
            front: None,
            signing: None,
            count: 0,
            late: OnceCell::new(),
            is_leaving: false,
            #[cfg(target_os = "macos")]
            leaving: VecDeque::new(),
            updates: Updates::new(&about, beside, &folder).map(Arc::new),
            is_updating: false,
            hears_sleep: false,
            shared: Shared::default(),
            tray: None,

            paster: Paster::new(about.allow.contains(&allowed::What::Paste)),
            marks: Marks::default(),
            #[cfg(target_os = "macos")]
            guide: None,
            #[cfg(target_os = "macos")]
            menu: menus::menu(&[], &WindowName::given(""), &about.name, &texts)?,
            texts: Arc::new(texts),
            folder,
            about,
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
            failed(&error);
        }
    }

    fn named(&self, name: &WindowName) -> Option<WindowId> {
        let mut all = self.windows.keys().copied();
        all.find(|id| WindowName::from(*id) == *name)
    }
}
