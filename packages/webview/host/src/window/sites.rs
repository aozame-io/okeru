//! The sites of other people that the maker of the app has written down (`sites`), each in a window of its own instead of in the browser.
//! Such a page is as in a browser and knows nothing of the app: the window has no answer to it, and it stores things in a place of its own.
use std::collections::HashMap;
use std::error::Error;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use tao::event_loop::{EventLoopProxy, EventLoopWindowTarget};
use tao::window::{Icon, Window, WindowBuilder, WindowId};
use wry::{NewWindowResponse, WebContext, WebView, WebViewBuilder};

use crate::app::about::About;
use crate::app::allowed::Allowed;
use crate::host::connect::{WebAddress, is_listed};
use crate::window::bounds::Wanted;
use crate::window::leaving::Ways;
use crate::window::placed::Placed;
#[cfg(not(target_os = "linux"))]
use crate::window::screen::refuse;
#[cfg(target_os = "macos")]
use crate::window::title_bar::mac::below;
use crate::window::{News, leaving, system};

struct Site {
    // Before the window, which it lies in
    view: WebView,
    window: Window,
    /// The person sees whose page it is.
    host: String,
    title: String,
}

impl Site {
    fn show_title(&self) {
        let (host, title) = (&self.host, &self.title);
        self.window.set_title(&if title.is_empty() {
            host.clone()
        } else {
            format!("{host} – {title}")
        });
    }
}

pub struct Sites {
    about: Arc<About>,
    news: EventLoopProxy<News>,
    folder: PathBuf,
    /// Not that of the app: in there, the files of the app have an address. Made with the first site: on Linux, each one starts a process.
    context: Option<WebContext>,
    open: HashMap<WindowId, Site>,
}

impl Sites {
    pub fn new(about: &Arc<About>, folder: &Path, news: &EventLoopProxy<News>) -> Self {
        Self {
            about: Arc::clone(about),
            news: news.clone(),
            folder: folder.join("sites"),
            context: None,
            open: HashMap::new(),
        }
    }

    pub fn has(&self, id: WindowId) -> bool {
        self.open.contains_key(&id)
    }

    pub fn all(&self) -> Vec<WindowId> {
        self.open.keys().copied().collect()
    }

    /// `from`: the window of the app whose page asked for it. A site can ask for another one, too.
    pub fn open(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        icon: Option<&Icon>,
        from: Option<&Window>,
        address: &str,
        wanted: Wanted,
    ) -> Result<(), Box<dyn Error>> {
        let last = || self.open.values().next().map(|site| &site.window);
        let placed = from.or_else(last).map_or_else(Placed::default, |window| {
            let beside = Placed::of(window, &Placed::default()).beside();
            beside.with(wanted, window.scale_factor())
        });
        let mut window = WindowBuilder::new()
            .with_window_icon(icon.cloned())
            .with_inner_size(placed.size());
        if let Some(at) = placed.position(events.available_monitors()) {
            #[cfg(target_os = "macos")]
            let at = below(at, events.available_monitors());
            window = window.with_position(at);
        }
        #[cfg(windows)]
        let window = {
            use tao::platform::windows::WindowBuilderExtWindows as _;
            window.with_taskbar_icon(icon.cloned())
        };
        let window = window.build(events)?;
        let id = window.id();
        let view = self.view(&window, address)?;
        let site = Site {
            view,
            window,
            host: String::new(),
            title: String::new(),
        };
        self.open.insert(id, site);
        self.is_at(id, address);
        Ok(())
    }

    fn view(&mut self, window: &Window, address: &str) -> Result<WebView, Box<dyn Error>> {
        let id = window.id();
        let (about, news) = (Arc::clone(&self.about), self.news.clone());
        let ways = Ways::new(
            move |address| is_listed(&about.sites, address),
            |address, _| system::visit(&address),
        );
        let (about, opening) = (Arc::clone(&self.about), ways.clone());
        let (titled, moved, opened) = (news.clone(), news.clone(), news);
        #[cfg(windows)]
        let meant = leaving::Meant::default();
        #[cfg(windows)]
        let guarded = meant.clone();
        let nothing = Allowed::new(vec![]);
        let context = self
            .context
            .get_or_insert_with(|| WebContext::new(Some(self.folder.clone())));
        let builder = WebViewBuilder::new_with_web_context(context)
            .with_clipboard(false)
            .with_permission_handler(move |kind| nothing.answer(kind))
            .with_devtools(cfg!(debug_assertions) || self.about.dev.is_some())
            .with_document_title_changed_handler(move |title| {
                let _ = titled.send_event(News::Title(id, title));
            })
            .with_on_page_load_handler(move |_, address| {
                let _ = moved.send_event(News::SiteAt(id, address));
            })
            .with_new_window_req_handler(move |address, said| {
                #[cfg(windows)]
                if !meant.next() {
                    return NewWindowResponse::Deny;
                }
                let place = Wanted::from(&said);
                if is_listed(&about.sites, &address) {
                    let _ = opened.send_event(News::Site(id, address, place));
                } else {
                    opening.visit(address, place);
                }
                NewWindowResponse::Deny
            })
            .with_hotkeys_zoom(true)
            .with_url(address);
        // What wry says when nobody says anything, but with SmartScreen: the page is of somebody else
        #[cfg(windows)]
        let builder = {
            use wry::WebViewBuilderExtWindows as _;
            builder.with_additional_browser_args(
                "--disable-features=msWebOOUI,msPdfOOUI --autoplay-policy=no-user-gesture-required",
            )
        };
        #[cfg(not(target_os = "linux"))]
        let builder = {
            let ways = ways;
            builder.with_navigation_handler(move |address| ways.goes(address))
        };
        #[cfg(target_os = "linux")]
        let view = {
            use tao::platform::unix::WindowExtUnix as _;
            use wry::{WebViewBuilderExtUnix as _, WebViewExtUnix as _};
            let view = builder.build_gtk(window.default_vbox().ok_or("the window has no room")?)?;
            leaving::guard(&view.webview(), &ways);
            view
        };
        #[cfg(not(target_os = "linux"))]
        let view = builder.build(window)?;
        #[cfg(target_os = "macos")]
        leaving::guard(&view);
        #[cfg(windows)]
        leaving::guard(&view, &guarded);
        #[cfg(not(target_os = "linux"))]
        refuse(&view);
        Ok(view)
    }

    /// Gives the web view that was in it.
    pub fn close(&mut self, id: WindowId) -> Option<WebView> {
        self.open.remove(&id).map(|site| site.view)
    }

    pub fn retitle(&mut self, id: WindowId, title: String) {
        if let Some(site) = self.open.get_mut(&id) {
            site.title = title;
            site.show_title();
        }
    }

    pub fn is_at(&mut self, id: WindowId, address: &str) {
        let Ok(address) = WebAddress::try_from(address.to_owned()) else {
            return;
        };
        if let Some(site) = self.open.get_mut(&id)
            && site.host != address.host()
        {
            address.host().clone_into(&mut site.host);
            site.title.clear();
            site.show_title();
        }
    }

    /// The one that the person is in.
    #[cfg(target_os = "macos")]
    pub fn front(&self) -> Option<WindowId> {
        let mut all = self.open.iter();
        all.find_map(|(id, site)| site.window.is_focused().then_some(*id))
    }

    #[cfg(target_os = "macos")]
    pub fn minimize(&self, id: WindowId) {
        if let Some(site) = self.open.get(&id) {
            site.window.set_minimized(true);
        }
    }

    #[cfg(target_os = "macos")]
    pub fn fill_screen(&self, id: WindowId) {
        use tao::window::Fullscreen;
        if let Some(Site { window, .. }) = self.open.get(&id) {
            let is_full = window.fullscreen().is_some();
            window.set_fullscreen((!is_full).then_some(Fullscreen::Borderless(None)));
        }
    }
}
