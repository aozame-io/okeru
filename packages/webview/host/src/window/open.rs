//! A new window, with its web view.
use super::address::{ADDRESS, WRITTEN, in_frames, is_own, of_page_itself};
use super::bounds::Wanted;
use super::close::Closing;
#[cfg(not(target_os = "macos"))]
use super::find;
use super::leaving::{self, Ways};
use super::placed::{Kind, Placed};
#[cfg(not(target_os = "linux"))]
use super::screen;
use super::{App, News, Shown, recover, system, title_bar};
use crate::app::allowed;
use crate::app::launch::{Begin, Launches};
use crate::files::{Files, disk};
use crate::host::pass::{Once, Pass};
use crate::host::{Host, Stands, connect};
use crate::names::WindowName;
use crate::programs::Programs;
use crate::programs::link::Linked;
#[cfg(target_os = "macos")]
use objc2::rc::Retained;
#[cfg(target_os = "macos")]
use objc2::runtime::AnyObject;
use recover::{Health, Reloaded};
use std::error::Error;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use tao::error::OsError;
use tao::event_loop::EventLoopWindowTarget;
#[cfg(windows)]
use tao::platform::windows::WindowBuilderExtWindows;
use tao::window::{Window, WindowBuilder, WindowId};
#[cfg(target_os = "macos")]
use wry::WebViewExtMacOS;
use wry::http::HeaderValue;
use wry::{NewWindowResponse, PageLoadEvent, WebView, WebViewBuilder};

/// The address is no server. A page that asks for something of it gets it from the window, or not at all. The rest is what wry says when
/// nobody says anything.
#[cfg(windows)]
const ARGUMENTS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required --host-resolver-rules=\"MAP app.localhost ^NOTFOUND\"";

fn kind_of(address: &str) -> Kind {
    let mut own = [ADDRESS, WRITTEN].into_iter();
    Kind::of(
        own.find_map(|own| address.strip_prefix(own))
            .unwrap_or_default(),
    )
}
/// Safari then has the page in its menu Develop. What would open it in the window itself is not public on a Mac.
#[cfg(target_os = "macos")]
fn inspectable(view: &WebView) {
    let view: Retained<AnyObject> = view.webview().into();
    // SAFETY: both take and give what is written here, and the second one is there only from macOS 13.3 on, which the first one tells.
    unsafe {
        let is_there: bool =
            objc2::msg_send![&*view, respondsToSelector: objc2::sel!(setInspectable:)];
        if is_there {
            let () = objc2::msg_send![&*view, setInspectable: true];
        }
    }
}
/// To show the web view takes a while, in which the page can begin already.
#[cfg(target_os = "linux")]
fn begin(view: &WebView, address: &str) -> wry::Result<()> {
    view.load_url(address)?;
    view.set_visible(true)?;
    view.focus()
}
/// The window shows the pages of the app, and nothing else.
fn ways_of(host: &Arc<Host>) -> Ways {
    let host = host.clone();
    Ways::new(is_own, move |address, place| host.visit(address, place))
}
impl App {
    /// What runs in the page of a window before all else.
    pub(super) fn added_for(&self, host: &Host) -> serde_json::Result<String> {
        Ok(of_page_itself(&format!(
            "const PASS = \"{}\", CLOSED = {}, WINDOW = {}, SYSTEM = \"{}\", ALLOWED = {}, OVERLAY = {}, RUNS = {}, LINKED = {}, ERRORS = {};\n{}",
            host.pass.word(),
            host.policy.is_some(),
            serde_json::to_string(&WindowName::from(host.id))?,
            std::env::consts::OS,
            self.allowed.names(),
            self.about.overlay,
            self.allowed.has(allowed::What::AnyCommand) || !self.about.runs.is_empty(),
            self.links.is_some(),
            self.about.error_log,
            self.added
        )))
    }
    /// Beside the last window of this kind, or where one was closed.
    pub(super) fn place_for(&self, kind: &Kind) -> Placed {
        let last_of = |is_it: &dyn Fn(&Shown) -> bool| {
            let all = self.windows.values().filter(|shown| is_it(shown));
            all.max_by_key(|shown| shown.number)
        };
        let beside = |shown: &Shown| self.place_of(shown).beside();
        last_of(&|shown| shown.kind == *kind)
            .map(beside)
            .or_else(|| Placed::read(&self.folder, kind))
            .or_else(|| last_of(&|_| true).map(beside))
            .unwrap_or_default()
    }
    pub(super) fn place_of(&self, shown: &Shown) -> Placed {
        let before = Placed::read(&self.folder, &shown.kind).unwrap_or_default();
        Placed::of(&shown.window, &before)
    }
    /// The oldest window of each kind says where the next one opens. The others were only put beside it.
    pub(super) fn keep_place(&self, shown: &Shown) {
        let is_before = |other: &Shown| other.kind == shown.kind && other.number < shown.number;
        if !self.windows.values().any(is_before) {
            self.place_of(shown).keep(&self.folder, &shown.kind);
        }
    }
    pub(super) fn policy(&self) -> Option<HeaderValue> {
        let policy = connect::policy(&self.about.connect, self.about.dev.is_some())?;
        // It is all letters that may stand there. If not, the page rather has too little
        let nothing = HeaderValue::from_static("default-src 'self'");
        Some(policy.parse().unwrap_or(nothing))
    }
    /// What answers to the page of a window.
    pub(super) fn host(&self, window: &Window, begin: Begin) -> Host {
        let host = Host {
            id: window.id(),
            #[cfg(windows)]
            handle: tao::platform::windows::WindowExtWindows::hwnd(window),
            page: self.page.clone(),
            files: Arc::new(Files::new(self.disk.clone())),
            disk: self.disk.clone(),
            watching: disk::Watching::default(),
            drafts: disk::Drafts::default(),
            launches: Launches::default(),
            fetches: Arc::default(),
            mail: Arc::default(),
            hears_windows: AtomicBool::new(false),
            pass: Pass::new(),
            once: Once::default(),
            about: self.about.clone(),
            policy: self.policy(),
            allowed: self.allowed.clone(),
            updates: self.updates.clone(),
            news: self.news.clone(),
            awake: Mutex::default(),
            helper: self.helper.clone(),
            links: self.links.clone(),
            linked: Linked::default(),
            programs: Programs::default(),
            reloaded: Reloaded::default(),
            stands: Stands::default(),
        };
        host.launch(begin);
        host
    }
    /// The colour behind the page. It would lie before what is behind a window that is transparent.
    pub(super) fn painted(&self) -> Option<[u8; 3]> {
        let is_clear = self.allowed.has(allowed::What::Transparent);
        self.about
            .background(system::is_dark())
            .filter(|_| !is_clear)
    }
    /// Without a page.
    pub(super) fn frame(
        &self,
        events: &EventLoopWindowTarget<News>,
        placed: &Placed,
        is_hidden: bool,
    ) -> Result<Window, OsError> {
        let mut window = WindowBuilder::new()
            .with_title(self.name.as_ref())
            .with_window_icon(self.icon.clone())
            .with_inner_size(placed.size())
            .with_maximized(placed.is_maximized())
            .with_transparent(self.allowed.has(allowed::What::Transparent))
            .with_visible(!is_hidden);
        if let Some(at) = placed.position(events.available_monitors()) {
            // There it is the place of the page in the window. A Mac may put a window back to where it was at first, so that has to be right
            #[cfg(target_os = "macos")]
            let at = if self.about.overlay {
                at
            } else {
                title_bar::mac::below(at, events.available_monitors())
            };
            window = window.with_position(at);
        }
        if let Some([red, green, blue]) = self.painted() {
            window = window.with_background_color((red, green, blue, 255));
        }
        if self.about.overlay {
            window = title_bar::without(window);
        }
        // Windows has another one for the taskbar
        #[cfg(windows)]
        let window = window.with_taskbar_icon(self.icon.clone());
        // What lies behind is mixed with what the window has itself. That is white at first, and only black leaves it as it is
        #[cfg(windows)]
        let window = if self.allowed.has(allowed::What::Transparent) {
            window.with_background_color((0, 0, 0, 255))
        } else {
            window
        };
        window.build(events)
    }
    pub fn open(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        begin: Begin,
        // What the page said of it, and how many dots of the screen one of that page has
        wanted: Option<(Wanted, f64)>,
        is_hidden: bool,
    ) -> Result<WindowId, Box<dyn Error>> {
        let address = begin.address();
        let kind = kind_of(&address);
        let placed = self.place_for(&kind);
        let placed = match wanted {
            Some((wanted, scale)) => placed.with(wanted, scale),
            None => placed,
        };
        let window = self.frame(events, &placed, is_hidden)?;
        let id = window.id();
        let host = Arc::new(self.host(&window, begin));
        self.hosts.add(id.into(), host.clone());
        let view = self.view(&window, &host, &address)?;
        #[cfg(windows)]
        find::watch(&view);
        #[cfg(target_os = "linux")]
        find::listen(&window, &self.news);
        self.count += 1;
        #[cfg(windows)]
        let unseen = if self.about.overlay {
            Some(self.unseen(&window)?)
        } else {
            None
        };
        let shown = Shown {
            kind,
            number: self.count,
            window,
            #[cfg(not(windows))]
            finder: None,
            view,
            host,
            closing: Closing::No,
            is_away: false,
            menu: None,
            popup: None,
            #[cfg(windows)]
            unseen,
            health: Health::default(),
        };
        self.windows.insert(id, shown);
        self.tell_of_windows();
        Ok(id)
    }
    /// The web view that fills the window, with the page.
    pub(super) fn view(
        &mut self,
        window: &Window,
        host: &Arc<Host>,
        address: &str,
    ) -> Result<WebView, Box<dyn Error>> {
        #[cfg(not(target_os = "macos"))]
        let painted = self.painted();
        let (id, name) = (host.id, WindowName::from(host.id));
        let (ways, opening) = (ways_of(host), ways_of(host));
        let added = self.added_for(host)?;
        let (titled, loaded) = (host.clone(), host.clone());
        let allowed = self.allowed.clone();
        // On Linux the first window takes the requests of all, for they share the context
        let is_taken = self.context.is_custom_protocol_registered("app");
        let mut builder =
            WebViewBuilder::new_with_web_context(&mut self.context).with_id(name.as_ref());
        if !is_taken {
            let hosts = self.hosts.clone();
            builder = builder.with_asynchronous_custom_protocol(
                "app".into(),
                move |name, request, responder| hosts.answer(name, request, responder),
            );
        }
        #[cfg(windows)]
        let meant = leaving::Meant::default();
        #[cfg(windows)]
        let guarded = meant.clone();
        let builder = builder
            .with_initialization_script_for_main_only(added, true)
            // On Linux the page asks the window for it (`src/page.ts`)
            .with_clipboard(cfg!(not(target_os = "linux")))
            .with_initialization_script_for_main_only(in_frames(host.policy.is_some()), false)
            .with_accept_first_mouse(self.about.click_through)
            .with_permission_handler(move |kind| allowed.answer(kind))
            .with_devtools(cfg!(debug_assertions) || self.about.dev.is_some())
            .with_document_title_changed_handler(move |title| titled.tell(News::Title(id, title)))
            .with_new_window_req_handler(move |address, said| {
                #[cfg(windows)]
                if !meant.next() {
                    return NewWindowResponse::Deny;
                }
                opening.visit(address, Wanted::from(&said));
                NewWindowResponse::Deny
            })
            .with_on_page_load_handler(move |event, _| {
                if matches!(event, PageLoadEvent::Started) {
                    loaded.page_begins();
                }
            })
            .with_hotkeys_zoom(true)
            .with_transparent(self.allowed.has(allowed::What::Transparent));
        #[cfg(not(target_os = "linux"))]
        let builder = builder
            .with_url(address)
            .with_navigation_handler(move |address| ways.goes(address));
        #[cfg(target_os = "macos")]
        let builder = {
            use wry::WebViewBuilderExtDarwin;
            let crashed = host.clone();
            builder.with_on_web_content_process_terminate_handler(move || {
                crashed.tell(News::Crashed(id, false));
            })
        };
        // On a Mac it would need what is not public there, and the window has it already
        #[cfg(not(target_os = "macos"))]
        let builder = match painted {
            Some([red, green, blue]) => builder.with_background_color((red, green, blue, 255)),
            None => builder,
        };
        #[cfg(windows)]
        let builder = {
            use wry::WebViewBuilderExtWindows;
            builder.with_additional_browser_args(ARGUMENTS)
        };
        #[cfg(target_os = "linux")]
        let view = {
            use tao::platform::unix::WindowExtUnix;
            use wry::{WebViewBuilderExtUnix, WebViewExtUnix};
            let room = window.default_vbox().ok_or("the window has no room")?;
            let view = builder.with_visible(false).build_gtk(room)?;
            system::as_elsewhere(&view, window, &self.name, &self.allowed, host);
            leaving::guard(&view.webview(), &ways);
            // Only now: with the first page begins the process that asks what is allowed (`Allowed::tell`), and it asks once
            begin(&view, address)?;
            view
        };
        #[cfg(target_os = "macos")]
        let view = builder.build(window)?;
        #[cfg(windows)]
        let view = builder.build(window).inspect_err(|error| {
            if system::has_older_open(error) {
                system::tell_of_older(window, &self.name, &self.language);
            }
        })?;
        #[cfg(target_os = "macos")]
        leaving::guard(&view);
        #[cfg(windows)]
        leaving::guard(&view, &guarded);
        #[cfg(not(target_os = "linux"))]
        if !self.allowed.has(crate::app::allowed::What::Screen) {
            screen::refuse(&view);
        }
        #[cfg(target_os = "macos")]
        if self.about.dev.is_some() {
            inspectable(&view);
        }
        #[cfg(not(target_os = "macos"))]
        recover::watch(&view, id, &self.news);
        Ok(view)
    }
    #[cfg(windows)]
    pub(super) fn unseen(
        &self,
        window: &Window,
    ) -> Result<title_bar::windows::Both, Box<dyn Error>> {
        use title_bar::windows::{Both, Over};
        let (id, news) = (window.id(), self.news.clone());
        Both::new(window, move |over| {
            let _ = news.send_event(match over {
                Over::Comes => News::Over(id, true),
                Over::Goes => News::Over(id, false),
                Over::Clicks => News::Zoom(id),
            });
        })
    }
}
