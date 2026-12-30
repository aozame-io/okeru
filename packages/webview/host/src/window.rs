//! The windows of the app, each with a web view that fills it.
use crate::about::About;
use crate::allowed::{self, Allowed};
use crate::asked::{Answer, Choice, Given, Once, Pass, Saying, failed, json};
use crate::badge::{Mark, Marks};
use crate::bounds::{self, Change, Wanted};
use crate::connect;
use crate::disk::{self, Disk};
use crate::files::Files;
#[cfg(not(windows))]
use crate::find::{Find, Finder};
use crate::guide::Look;
#[cfg(target_os = "macos")]
use crate::guide::{Begun, Guide};
use crate::helper::{self, Helper, Speaks};
use crate::host::{Host, Hosts, Stands};
use crate::icon;
use crate::identity::{self, Verify};
use crate::launch::{self, Begin, Launch, Launches};
use crate::leaving::{self, Ways};
use crate::link::{Linked, Links};
use crate::menus::{self, Chosen, Item, Popup, Role, Shared, Shortcut, Tray, What, WhenClosed};
use crate::names::{AppName, Keys, NoticeId, Pasted, Place, WindowName};
use crate::notices::{self, Notice};
use crate::page::Page;
use crate::paste::Paster;
use crate::placed::{Kind, Placed};
use crate::programs::Programs;
#[cfg(not(windows))]
use crate::recent;
use crate::screens;
use crate::sites::Sites;
use crate::system;
use crate::title_bar::{self, Bar, Hold};
use crate::update::Updates;
#[cfg(target_os = "macos")]
use objc2::{rc::Retained, runtime::AnyObject};
use std::cell::OnceCell;
use std::collections::HashMap;
#[cfg(target_os = "macos")]
use std::collections::VecDeque;
use std::error::Error;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tao::error::OsError;
use tao::event_loop::{EventLoopProxy, EventLoopWindowTarget};
#[cfg(windows)]
use tao::platform::windows::WindowBuilderExtWindows;
use tao::window::{Fullscreen, Icon, Window, WindowBuilder, WindowId};
#[cfg(target_os = "macos")]
use wry::WebViewExtMacOS;
use wry::http::HeaderValue;
use wry::{
    NewWindowResponse, PageLoadEvent, RequestAsyncResponder, WebContext, WebView, WebViewBuilder,
};

mod between;
pub mod recover;
pub use between::Between;
use recover::{Health, Reloaded};

/// What has to be done on the first thread, where the windows are.
pub enum News {
    Title(WindowId, String),
    Choose(WindowId, Choice, RequestAsyncResponder),
    /// The person has chosen these, and they are there.
    Used(Vec<PathBuf>),
    /// The page has said whether it would lose something.
    Closing(WindowId, bool),
    Close(WindowId),
    /// Its page has had time enough to answer.
    Silent(WindowId),
    /// The person wants to go on with it.
    Stay(WindowId),
    AskToClose(WindowId),
    /// `alert` or `confirm`.
    Say(WindowId, Saying, RequestAsyncResponder),
    Print(WindowId),
    /// The person looks for words in the page.
    #[cfg(target_os = "linux")]
    Find(WindowId, Find),
    /// The person clicked on this notification.
    #[cfg(target_os = "macos")]
    Notified(crate::notified::Name),
    /// `notify()` of the page.
    Notice(Box<Notice>, RequestAsyncResponder),
    Unnotice(NoticeId),
    /// The person pressed one of those, and this page is to open. Without one, only the app comes to the front.
    #[cfg_attr(windows, expect(dead_code, reason = "the program is opened once more"))]
    Pressed(Option<Place>),
    /// What is in the clipboard.
    #[cfg(not(windows))]
    Copied(RequestAsyncResponder),
    #[cfg(not(windows))]
    Copy(String),
    /// The page of this window opens another one for a page of the app.
    Open(WindowId, String, Wanted),
    /// The same for a site of `sites`.
    Site(WindowId, String, Wanted),
    /// Where the window of such a site is by now.
    SiteAt(WindowId, String),
    /// The app was opened again, or on a Mac chosen in the menu of a file.
    Launch(Launch),
    /// From the menu or the Dock of a Mac.
    #[cfg(target_os = "macos")]
    Quit,
    /// The web view that was closed first may go now.
    #[cfg(target_os = "macos")]
    LetGo,
    SetMenu(WindowId, Vec<Item>, RequestAsyncResponder),
    ShowPopup(WindowId, Popup, RequestAsyncResponder),
    SetTray(WindowId, Option<Tray>, RequestAsyncResponder),
    /// Whether the desktop has taken it: the one that was made as this one.
    #[cfg(target_os = "linux")]
    LookAtTray(u32),
    SetShortcuts(WindowId, Vec<Shortcut>, RequestAsyncResponder),
    /// The system asks the person who they are.
    Verify(WindowId, Verify, RequestAsyncResponder),
    LookAtKey(WindowId, Keys, RequestAsyncResponder),
    WhenClosed(WhenClosed),
    /// In a menu, by the picture beside the clock or by a key.
    Chosen(Chosen),
    /// Into the app that was in front before.
    Paste(WindowId, Option<Pasted>, RequestAsyncResponder),
    /// Whether the other app is in front by now.
    Pasting,
    /// Something for the page to hear.
    Run(WindowId, String),
    /// Whether the app may do that.
    MayPaste(RequestAsyncResponder),
    /// The same, and the person is asked.
    AskToPaste(Option<Look>, RequestAsyncResponder),
    /// The settings may have moved, or the person has allowed it.
    #[cfg(target_os = "macos")]
    Guide,
    /// A page wants to know of `Slept`.
    WatchSleep(RequestAsyncResponder),
    /// The computer goes to sleep, or has woken up.
    Slept(bool),
    Screens(WindowId, RequestAsyncResponder),
    Show(WindowId),
    Hide(WindowId),
    Bounds(WindowId, RequestAsyncResponder),
    Change(WindowId, Change),
    Mark(WindowId, Mark),
    /// What the page has to do with the other windows of the app.
    Between(WindowId, Between),
    /// The page wants the app to go on as the newer version.
    Update,
    Bar(WindowId, Bar, RequestAsyncResponder),
    Hold(WindowId, Hold),
    Zoom(WindowId),
    /// The mouse is on the button that the page has painted, or has left it.
    #[cfg(windows)]
    Over(WindowId, bool),
    /// The process of the page has ended, or all of the web view.
    Crashed(WindowId, bool),
    /// After too many crashes, the person wants the page once more.
    OpenAgain(WindowId),
    #[cfg(target_os = "macos")]
    Beat,
    /// The page seems to hang.
    #[cfg(not(target_os = "macos"))]
    Suspect(WindowId),
    /// It has answered.
    Alive(WindowId),
    /// Whether it has. The number says which turn of looking it is.
    Look(WindowId, u32),
    /// The person was asked about a page that hangs, and wants it to be loaded anew or waits.
    Unfreeze(WindowId, bool),
}

/// How far the closing of a window has come. It is asked for again and again when a key is held, or when the page is slow.
enum Closing {
    No,
    /// The page has not said yet whether it would lose something.
    PageIsAsked(Instant),
    PersonIsAsked,
}
/// A page that has not answered after this long will not do so any more.
const SILENT: Duration = Duration::from_secs(3);
/// So long a web view stays after its window has closed. `WebKit` may hold it until what the page has drawn last has come. Were it the last
/// one to hold it, the view would end in the middle of that, and macOS 15 then reads what is no longer there: the whole app crashes, with all
/// its other windows (seen in about one of some hundred runs of `tests/makers.ts`). `WebKit` mended the same for iOS in 7069e61f5.
/// The page goes on for as long, so it is not more than a moment. (To load `about:blank` instead does not end it: it then stayed for longer.)
///
/// The app does not end before that either. `WebKit` writes what the page put into `localStorage` to the disk half a second later
/// (`transactionDuration` in its `SQLiteStorageArea.cpp`), from a process that a Mac ends together with the app: it would be lost.
#[cfg(target_os = "macos")]
const LINGERS: Duration = Duration::from_secs(1);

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

/// Where every web view finds the page.
pub const ADDRESS: &str = "app://localhost/";
/// How the web view of Windows writes that. Elsewhere this would be the address of a server on this computer, whoever that belongs to.
pub const WRITTEN: &str = if cfg!(windows) {
    "http://app.localhost/"
} else {
    ADDRESS
};

/// The address is no server. A page that asks for something of it gets it from the window, or not at all. The rest is what wry says when
/// nobody says anything.
#[cfg(windows)]
const ARGUMENTS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required --host-resolver-rules=\"MAP app.localhost ^NOTFOUND\"";

/// Windows runs what is added in every frame of the page, also in those of other sites. They must not come to know the word in it.
fn of_page_itself(script: &str) -> String {
    format!(
        "if (window === window.top && location.href.startsWith('{WRITTEN}')) {{ (() => {{ {script}\n}})(); }}"
    )
}
/// For the frames in the page. There is nothing secret in it. Those of the app itself show their dialogs by way of the page: the web views of
/// Linux and of a Mac show them as little as those of another site. And a link of another site that leads the whole window away goes to the
/// browser anyway, but the web view of Linux would first give up what the page is loading. `closed`: the app says where it connects to. Then
/// no frame that is not of another site has what no policy holds back (`src/page/connect.ts`), whatever the page has made of its own.
fn in_frames(closed: bool) -> String {
    format!(
        r"if (window !== window.top) {{
  if ({closed} && (location.href.startsWith('{WRITTEN}') || !/^https?:$/.test(location.protocol))) {{
    delete window.RTCPeerConnection;
    delete window.webkitRTCPeerConnection;
  }}
  try {{
    const {{ alert, confirm, prompt }} = window.top;
    Object.assign(window, {{ alert, confirm, prompt }});
  }} catch {{
    addEventListener('click', (event) => {{
      const link = event.composedPath().find((one) => one instanceof HTMLAnchorElement);
      if (link && (link.target === '_top' || (link.target === '_parent' && window.parent === window.top))) link.target = '_blank';
    }}, true);
  }}
}}"
    )
}
/// Whether it is a page of the app.
pub fn is_own(address: &str) -> bool {
    address.starts_with(WRITTEN) || address.starts_with(ADDRESS)
}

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

/// Whether the text is in the clipboard now.
#[cfg(windows)]
fn copy(window: &Window, text: &str) -> bool {
    use tao::platform::windows::WindowExtWindows;
    crate::clipboard::write(text, window.hwnd() as _)
}
#[cfg(not(windows))]
fn copy(_: &Window, text: &str) -> bool {
    crate::clipboard::write(text)
}
fn answered(said: Result<(), String>) -> Answer {
    match said {
        Ok(()) => json(&()),
        Err(error) => failed(&std::io::Error::other(error)),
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
    /// What runs in the page of a window before all else.
    fn added_for(&self, host: &Host) -> serde_json::Result<String> {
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
    pub fn is_done(&self) -> bool {
        #[cfg(target_os = "macos")]
        if !self.leaving.is_empty() {
            return false;
        }
        self.windows.is_empty()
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
            crate::log::failed(&error);
        }
    }
    /// Beside the last window of this kind, or where one was closed.
    fn place_for(&self, kind: &Kind) -> Placed {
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
    fn place_of(&self, shown: &Shown) -> Placed {
        let before = Placed::read(&self.folder, &shown.kind).unwrap_or_default();
        Placed::of(&shown.window, &before)
    }
    /// The oldest window of each kind says where the next one opens. The others were only put beside it.
    fn keep_place(&self, shown: &Shown) {
        let is_before = |other: &Shown| other.kind == shown.kind && other.number < shown.number;
        if !self.windows.values().any(is_before) {
            self.place_of(shown).keep(&self.folder, &shown.kind);
        }
    }
    fn policy(&self) -> Option<HeaderValue> {
        let policy = connect::policy(&self.about.connect, self.about.dev.is_some())?;
        // It is all letters that may stand there. If not, the page rather has too little
        let nothing = HeaderValue::from_static("default-src 'self'");
        Some(policy.parse().unwrap_or(nothing))
    }
    /// What answers to the page of a window.
    fn host(&self, window: &Window, begin: Begin) -> Host {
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
    fn painted(&self) -> Option<[u8; 3]> {
        let is_clear = self.allowed.has(allowed::What::Transparent);
        self.about
            .background(system::is_dark())
            .filter(|_| !is_clear)
    }
    /// Without a page.
    fn frame(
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
        crate::find::watch(&view);
        #[cfg(target_os = "linux")]
        crate::find::listen(&window, &self.news);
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
    fn view(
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
        if !self.allowed.has(crate::allowed::What::Screen) {
            crate::screen::refuse(&view);
        }
        #[cfg(target_os = "macos")]
        if self.about.dev.is_some() {
            inspectable(&view);
        }
        #[cfg(not(target_os = "macos"))]
        recover::watch(&view, id, &self.news);
        Ok(view)
    }
    /// The app is opened, for the first time or again.
    pub fn launch(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        launch: Launch,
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
            crate::dock::come_forward();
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
    fn is_back_again(&mut self) {
        if self.windows.is_empty() {
            self.is_leaving = false;
            self.is_updating = false;
        }
        #[cfg(target_os = "macos")]
        crate::dock::come_forward();
    }
    fn used_last(&self) -> Option<WindowId> {
        let front = self.front.filter(|id| self.windows.contains_key(id));
        front.or_else(|| self.windows.keys().next().copied())
    }
    /// The person finds these again beside the app, when it is one that opens files.
    fn used(&self, paths: Vec<PathBuf>) {
        let there: Vec<_> = paths.into_iter().filter(|path| path.exists()).collect();
        // Neither whoever makes the app nor a test is such a person
        let is_real = self.about.dev.is_none() && !self.about.test;
        if is_real && !self.about.kinds.is_empty() && !there.is_empty() {
            #[cfg(windows)]
            crate::jump_list::set(self.about.shortcuts.clone(), self.folder.clone(), there);
            #[cfg(not(windows))]
            for path in &there {
                recent::add(path);
            }
        }
    }
    /// Each file and each link on its own, unless one window is to have all. Nothing when it is only the app itself.
    fn begins(&self, launch: Launch) -> Vec<Begin> {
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
    fn hand_in(&mut self, begin: Begin) -> Result<(), Box<dyn Error>> {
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
    fn put_away(&mut self, id: WindowId) -> bool {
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
                crate::dock::show(false);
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
    fn ask_to_close(&mut self, id: WindowId) {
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
    fn let_go(&mut self, id: WindowId) {
        let Some(shown) = self.windows.get_mut(&id) else {
            return;
        };
        shown.closing = Closing::PageIsAsked(Instant::now());
        if shown.health.is_gone || shown.view.evaluate_script("okeruLeave()").is_err() {
            return self.close(id);
        }
        let news = self.news.clone();
        std::thread::spawn(move || {
            std::thread::sleep(SILENT);
            let _ = news.send_event(News::Silent(id));
        });
    }
    fn close_silent(&mut self, id: WindowId) {
        let closing = self.windows.get(&id).map(|shown| &shown.closing);
        if matches!(closing, Some(Closing::PageIsAsked(since)) if since.elapsed() >= SILENT) {
            self.close(id);
        }
    }
    /// The window does not close after all, and so neither does the app.
    fn stay(&mut self, id: WindowId) {
        self.is_leaving = false;
        self.is_updating = false;
        if let Some(shown) = self.windows.get_mut(&id) {
            shown.closing = Closing::No;
        }
    }
    /// Asks the page of each window.
    fn quit(&mut self) {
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
    fn set_menu(&mut self, id: WindowId, items: &[Item]) -> Result<(), Box<dyn Error>> {
        let made = menus::menu(items, &id.into())?;
        let Some(shown) = self.windows.get_mut(&id) else {
            return Ok(());
        };
        let before = shown.menu.take();
        #[cfg(target_os = "linux")]
        {
            use tao::platform::unix::WindowExtUnix;
            let window = shown.window.gtk_window();
            if let Some(before) = before {
                before.remove_for_gtk_window(window)?;
            }
            if !items.is_empty() {
                made.init_for_gtk_window(window, shown.window.default_vbox())?;
                if let Some(bar) = made.clone().gtk_menubar_for_gtk_window(window) {
                    menus::color(&bar);
                }
                // Its place is that of the title bar, which the page paints. The page then looks for the keys (`src/page/system.ts`)
                if self.about.overlay {
                    made.hide_for_gtk_window(window)?;
                }
            }
        }
        #[cfg(windows)]
        {
            use tao::platform::windows::WindowExtWindows;
            let window = shown.window.hwnd();
            // SAFETY: it is the handle of a window that is there, as it is one of ours.
            unsafe {
                if let Some(before) = before {
                    before.remove_for_hwnd(window)?;
                }
                if !items.is_empty() {
                    made.init_for_hwnd(window)?;
                    if self.about.overlay {
                        made.hide_for_hwnd(window)?;
                    }
                }
            }
        }
        #[cfg(target_os = "macos")]
        {
            // It is gone only after the new one has taken its place
            if shown.window.is_focused() {
                made.init_for_nsapp();
            }
            drop(before);
        }
        shown.menu = Some(made);
        Ok(())
    }
    /// The systems come back from it only once it is closed.
    fn show_popup(&mut self, id: WindowId, popup: &Popup) -> Result<(), Box<dyn Error>> {
        use muda::ContextMenu;
        let menu = menus::plain(&popup.items, &id.into())?;
        let Some(shown) = self.windows.get_mut(&id) else {
            return Ok(());
        };
        let menu = &*shown.popup.insert(menu);
        #[cfg(target_os = "linux")]
        {
            use tao::platform::unix::WindowExtUnix;
            use wry::WebViewExtUnix;
            // The place is one of the window, which has its own menus above the page
            let page = gtk::prelude::WidgetExt::allocation(&shown.view.webview());
            let at = popup.at.map(|(x, y)| {
                muda::dpi::LogicalPosition::new(x + f64::from(page.x()), y + f64::from(page.y()))
            });
            menu.show_context_menu_for_gtk_window(
                shown.window.gtk_window().as_ref(),
                at.map(Into::into),
            );
        }
        #[cfg(windows)]
        {
            use tao::platform::windows::WindowExtWindows;
            let at = popup
                .at
                .map(|(x, y)| muda::dpi::PhysicalPosition::new(x, y));
            // SAFETY: it is the handle of a window that is there, as it is one of ours.
            unsafe { menu.show_context_menu_for_hwnd(shown.window.hwnd(), at.map(Into::into)) };
        }
        #[cfg(target_os = "macos")]
        {
            use tao::platform::macos::WindowExtMacOS;
            let at = popup.at.map(|(x, y)| muda::dpi::LogicalPosition::new(x, y));
            // SAFETY: it is the view of a window that is there, as it is one of ours.
            unsafe {
                menu.show_context_menu_for_nsview(shown.window.ns_view(), at.map(Into::into))
            };
        }
        Ok(())
    }
    /// A Mac has the menus of the window in front.
    #[cfg(target_os = "macos")]
    pub fn show_menu(&self, id: Option<WindowId>) {
        let shown = id.and_then(|id| self.windows.get(&id));
        let own = shown.and_then(|shown| shown.menu.as_ref());
        own.unwrap_or(&self.menu).init_for_nsapp();
    }
    /// What the page would get there.
    fn file(&self, address: &str) -> std::io::Result<Vec<u8>> {
        if let Some(server) = self.about.dev {
            return server.file(address);
        }
        self.page.read(address, None).map(|part| part.bytes)
    }
    fn set_tray(&mut self, id: WindowId, tray: Option<Tray>) -> Result<(), Box<dyn Error>> {
        let Some(tray) = tray else {
            self.shared.remove_tray();
            // There is no other way back to a window that is hidden
            #[cfg(target_os = "macos")]
            crate::dock::show(true);
            return Ok(());
        };
        let file = match &tray.icon {
            Some(address) => self.file(address.as_ref()).ok(),
            None => icon::file_beside(&self.beside),
        };
        let picture = file.and_then(|file| icon::dots(&file));
        self.shared.set_tray(&tray, &id.into(), picture, &self.news)
    }
    pub fn show_all(&mut self) {
        let all: Vec<_> = self.windows.keys().copied().collect();
        for id in all {
            self.show(id);
        }
    }
    fn show(&mut self, id: WindowId) {
        if let Some(shown) = self.windows.get_mut(&id) {
            shown.is_away = false;
            #[cfg(target_os = "macos")]
            crate::dock::show(true);
            shown.window.set_visible(true);
            shown.window.set_minimized(false);
            shown.window.set_focus();
        }
    }
    /// Whether the app may paste already.
    #[cfg(not(target_os = "macos"))]
    fn ask_to_paste(&self, _: Option<Look>) -> bool {
        self.paster.ask()
    }
    #[cfg(target_os = "macos")]
    fn follow(&mut self) {
        let may = self.paster.may();
        self.guide.take_if(|guide| may || !guide.follow());
        if self.guide.is_some() {
            crate::guide::later(&self.news);
        }
    }
    #[cfg(target_os = "macos")]
    fn ask_to_paste(&mut self, look: Option<Look>) -> bool {
        let may = self.paster.ask();
        let is_followed = self.guide.is_some();
        self.guide = look.filter(|_| !may).and_then(|look| {
            Guide::new(&Begun {
                name: &self.name,
                language: &self.language,
                look,
            })
        });
        if self.guide.is_some() && !is_followed {
            crate::guide::later(&self.news);
        }
        may
    }
    fn named(&self, name: &WindowName) -> Option<WindowId> {
        let mut all = self.windows.keys().copied();
        all.find(|id| WindowName::from(*id) == *name)
    }
    #[cfg(not(windows))]
    fn find(&mut self, id: WindowId, find: Find) {
        if let Some(shown) = self.windows.get_mut(&id) {
            if shown.finder.is_none() {
                shown.finder = Finder::new(&shown.view, self.about.overlay, &self.language);
            }
            if let Some(finder) = &shown.finder {
                finder.go(&shown.view, find);
            }
        }
    }
    fn choose(&mut self, chosen: Chosen) -> Result<(), Box<dyn Error>> {
        #[cfg(target_os = "macos")]
        if let Chosen::Find(find) = chosen {
            if let Some(id) = self.front {
                self.find(id, find);
            }
            return Ok(());
        }
        let Chosen::Of(name, what) = chosen else {
            self.quit();
            return Ok(());
        };
        let Some(id) = self.named(&name) else {
            return Ok(());
        };
        // A Mac has one menu for all windows
        #[cfg(target_os = "macos")]
        if let What::Does(role @ (Role::Close | Role::Minimize | Role::Fullscreen)) = &what
            && let Some(site) = self.sites.front()
        {
            match role {
                Role::Close => drop(self.close_site(site)),
                Role::Minimize => self.sites.minimize(site),
                _ => self.sites.fill_screen(site),
            }
            return Ok(());
        }
        match what {
            What::Does(Role::Quit) => self.quit(),
            What::Does(Role::Close) => self.ask_to_close(id),
            #[cfg(not(windows))]
            What::Does(Role::Find) => self.find(id, Find::Open),
            #[cfg(windows)]
            What::Does(Role::Find) => {
                if let Some(shown) = self.windows.get(&id) {
                    crate::find::open(&shown.view)?;
                }
            }
            What::Does(Role::Minimize) => {
                if let Some(shown) = self.windows.get(&id) {
                    shown.window.set_minimized(true);
                }
            }
            What::Does(Role::Fullscreen) => {
                if let Some(Shown { window, .. }) = self.windows.get(&id) {
                    let is_full = window.fullscreen().is_some();
                    window.set_fullscreen((!is_full).then_some(Fullscreen::Borderless(None)));
                }
            }
            #[cfg(target_os = "linux")]
            What::Does(role) => {
                if let Some(shown) = self.windows.get(&id) {
                    crate::clipboard::edit(&shown.view, role);
                }
            }
            // The other systems do it themselves
            #[cfg(not(target_os = "linux"))]
            What::Does(_) => {}
            What::Tray => {
                self.show(id);
                self.tell_chosen(id, "tray", true)?;
            }
            What::Line(line) => self.tell_chosen(id, line.as_ref(), false)?,
        }
        Ok(())
    }
    fn tell_chosen(&self, id: WindowId, what: &str, is_tray: bool) -> Result<(), Box<dyn Error>> {
        if let Some(shown) = self.windows.get(&id) {
            let what = serde_json::to_string(what)?;
            let script = format!("okeruChosen({what}, {is_tray})");
            shown.view.evaluate_script(&script)?;
        }
        Ok(())
    }
    /// Gives the page how far from the left the buttons of the system reach.
    fn lay_bar(&self, id: WindowId, bar: Bar, responder: RequestAsyncResponder) {
        let Some(shown) = self.windows.get(&id) else {
            return;
        };
        #[cfg(target_os = "macos")]
        let reach = title_bar::mac::place(&shown.window, &shown.view, bar.height);
        #[cfg(windows)]
        if let Some(unseen) = &shown.unseen {
            unseen.place(&shown.window, bar.button);
        }
        #[cfg(target_os = "linux")]
        let _ = (shown, bar);
        #[cfg(not(target_os = "macos"))]
        let reach = 0.0;
        responder.respond(json(&reach));
    }
    #[cfg(windows)]
    fn unseen(&self, window: &Window) -> Result<title_bar::windows::Both, Box<dyn Error>> {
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
    /// On the icon of the app, as the windows want it.
    pub fn show_marks(&self) {
        #[cfg(target_os = "linux")]
        self.marks.show(&self.about.id);
        #[cfg(target_os = "macos")]
        if let Some(shown) = self.windows.values().next() {
            self.marks.show(&shown.window);
        }
        #[cfg(windows)]
        for shown in self.windows.values() {
            self.marks.show(&shown.window);
        }
    }
    fn mark(&mut self, id: WindowId, mark: Mark) {
        if self.windows.contains_key(&id) {
            self.marks.hear(id, mark);
            self.show_marks();
        }
    }
    fn close(&mut self, id: WindowId) {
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
    fn close_site(&mut self, id: WindowId) -> bool {
        let gone = self.sites.close(id);
        #[cfg(target_os = "macos")]
        if let Some(view) = &gone {
            self.linger(view);
        }
        gone.is_some()
    }
    /// What the app has kept for a window that is gone.
    fn forget(&mut self, id: WindowId, host: &Host) {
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
    fn linger(&mut self, view: &WebView) {
        self.leaving.push_back(view.webview().into());
        let news = self.news.clone();
        std::thread::spawn(move || {
            std::thread::sleep(LINGERS);
            let _ = news.send_event(News::LetGo);
        });
    }
    /// What is in the window would be lost, so the person decides.
    fn ask_to_leave(&mut self, id: WindowId) {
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
    /// The person has clicked on a notification.
    #[cfg(target_os = "macos")]
    fn notified(&self, name: &crate::notified::Name) -> Result<(), Box<dyn Error>> {
        let id = self.named(&name.of);
        if let Some(shown) = id.and_then(|id| self.windows.get(&id)) {
            shown.window.set_focus();
            let id = serde_json::to_string(name.id.as_ref())?;
            shown
                .view
                .evaluate_script(&format!("okeruNotified({id})"))?;
        }
        Ok(())
    }
    fn choose_files(&self, id: WindowId, choice: &Choice, responder: RequestAsyncResponder) {
        let Some(shown) = self.windows.get(&id) else {
            return;
        };
        let paths = system::choose(&shown.window, choice, self.about.test);
        let host = shown.host.clone();
        let news = self.news.clone();
        system::wait(paths, move |paths| {
            // Nobody puts something else there before the page has it
            let given = host.with_turn(|| {
                let given = paths.iter().map(|path| Given::new(&host.files, path));
                given.collect::<Vec<_>>()
            });
            responder.respond(json(&given));
            let _ = news.send_event(News::Used(paths));
        });
    }
    /// Only once, and only for an app that wants it.
    fn watch_sleep(&mut self) -> std::io::Result<()> {
        if !self.hears_sleep {
            crate::power::watch(&self.news)?;
            self.hears_sleep = true;
        }
        Ok(())
    }
    fn slept(&self, is_asleep: bool) -> wry::Result<()> {
        let script = format!("okeruSlept({is_asleep})");
        self.windows
            .values()
            .try_for_each(|shown| shown.view.evaluate_script(&script))
    }
    fn screens(&self, id: WindowId) -> Vec<screens::Screen> {
        let shown = self.windows.get(&id);
        shown.map_or_else(Vec::new, |shown| screens::all(&shown.window))
    }
    fn say(&self, id: WindowId, saying: &Saying, responder: RequestAsyncResponder) {
        if let Some(shown) = self.windows.get(&id) {
            let said = system::say(&shown.window, &self.name, &saying.text, saying.asks);
            let host = shown.host.clone();
            host.stands.begin();
            system::wait(said, move |agreed| {
                host.stands.end();
                responder.respond(json(&agreed));
            });
        }
    }
    fn retitle(&mut self, id: WindowId, title: &str) {
        if self.sites.has(id) {
            return self.sites.retitle(id, title.to_owned());
        }
        if let Some(shown) = self.windows.get(&id) {
            let own = self.name.as_ref();
            shown
                .window
                .set_title(if title.is_empty() { own } else { title });
        }
        self.tell_of_windows();
    }
    pub fn hear(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        news: News,
    ) -> Result<(), Box<dyn Error>> {
        match news {
            News::Open(from, address, wanted) => {
                let from = self.windows.get(&from);
                let scale = from.map_or(1.0, |shown| shown.window.scale_factor());
                self.open(events, Begin::at(address), Some((wanted, scale)), false)?;
            }
            News::Site(from, address, wanted) => {
                let beside = self.windows.get(&from).map(|shown| &shown.window);
                self.sites
                    .open(events, self.icon.as_ref(), beside, &address, wanted)?;
            }
            News::SiteAt(id, address) => self.sites.is_at(id, &address),
            News::Launch(launch) => self.launch(events, launch)?,
            News::Notice(notice, responder) => {
                notices::show(&notice, &self.about, &self.folder, &self.news, responder);
            }
            News::Unnotice(id) => notices::take_back(&id, &self.about, &self.news),
            News::Pressed(page) => self.pressed(events, page)?,
            #[cfg(target_os = "macos")]
            News::Quit => self.quit(),
            #[cfg(target_os = "macos")]
            News::LetGo => drop(self.leaving.pop_front()),
            News::SetMenu(id, items, responder) => {
                let said = self.set_menu(id, &items).map_err(|error| error.to_string());
                responder.respond(answered(said));
            }
            News::ShowPopup(id, popup, responder) => {
                let said = self
                    .show_popup(id, &popup)
                    .map_err(|error| error.to_string());
                responder.respond(answered(said));
            }
            News::SetTray(id, tray, responder) => {
                let said = self.set_tray(id, tray).map_err(|error| error.to_string());
                responder.respond(answered(said));
            }
            #[cfg(target_os = "linux")]
            News::LookAtTray(which) => self.shared.look_at_tray(which, &self.news),
            News::SetShortcuts(id, shortcuts, responder) => {
                let refused = self.shared.set_keys(&shortcuts, &id.into(), &self.news);
                let refused: Vec<&str> = refused.iter().map(AsRef::as_ref).collect();
                responder.respond(json(&refused));
            }
            News::Verify(id, verify, responder) => {
                if let Some(shown) = self.windows.get(&id) {
                    identity::verify(&shown.window, &verify.reason, move |verdict| {
                        responder.respond(json(&verdict));
                    });
                }
            }
            News::LookAtKey(id, key, responder) => {
                responder.respond(json(&self.shared.look_at_key(&key, &id.into())));
            }
            News::WhenClosed(what) => self.shared.when_closed = what,
            #[cfg(target_os = "macos")]
            News::Chosen(Chosen::Page(open)) => {
                let open = Some(open);
                self.launch(
                    events,
                    Launch {
                        open,
                        ..Launch::default()
                    },
                )?;
            }
            News::Chosen(chosen) => self.choose(chosen)?,
            News::Run(id, script) => {
                if let Some(shown) = self.windows.get(&id) {
                    // The page may be on its way to another one
                    let _ = shown.view.evaluate_script(&script);
                }
            }
            News::WatchSleep(responder) => {
                let said = self.watch_sleep().map_err(|error| error.to_string());
                responder.respond(answered(said));
            }
            News::Slept(is_asleep) => self.slept(is_asleep)?,
            News::Screens(id, responder) => responder.respond(json(&self.screens(id))),
            News::Between(id, what) => self.between(events, id, what),
            news => self.hear_of_one(news)?,
        }
        Ok(())
    }
    /// What only the window itself is to do, or what the person is asked in it.
    fn hear_of_one(&mut self, news: News) -> Result<(), Box<dyn Error>> {
        match news {
            News::Paste(id, text, responder) => {
                if let Some(shown) = self.windows.get(&id) {
                    let copy = |text: &str| copy(&shown.window, text);
                    self.paster
                        .begin(text.as_ref(), copy, responder, &self.news);
                }
            }
            News::Pasting => self.paster.go_on(&self.news),
            News::MayPaste(responder) => {
                let may = self.paster.may();
                // The page goes on now, and nothing is to stand there that asks for it
                #[cfg(target_os = "macos")]
                self.guide.take_if(|_| may);
                responder.respond(json(&may));
            }
            News::AskToPaste(look, responder) => {
                responder.respond(json(&self.ask_to_paste(look)));
            }
            #[cfg(target_os = "macos")]
            News::Guide => self.follow(),
            News::Show(id) => self.show(id),
            News::Hide(id) => {
                if let Some(shown) = self.windows.get(&id) {
                    shown.window.set_visible(false);
                }
            }
            News::Bounds(id, responder) => {
                if let Some(shown) = self.windows.get(&id) {
                    responder.respond(json(&bounds::of(&shown.window)));
                }
            }
            News::Change(id, change) => {
                if let Some(shown) = self.windows.get(&id) {
                    change.apply(&shown.window);
                }
            }
            News::Bar(id, bar, responder) => self.lay_bar(id, bar, responder),
            News::Hold(id, hold) => {
                if let Some(shown) = self.windows.get(&id) {
                    hold.drag(&shown.window);
                }
            }
            News::Zoom(id) => {
                if let Some(shown) = self.windows.get(&id) {
                    title_bar::zoom(&shown.window);
                }
            }
            #[cfg(windows)]
            News::Over(id, is_over) => {
                if let Some(shown) = self.windows.get(&id) {
                    shown
                        .view
                        .evaluate_script(&format!("okeruOver({is_over})"))?;
                }
            }
            News::Mark(id, mark) => self.mark(id, mark),
            News::AskToClose(id) => self.ask_to_close(id),
            #[cfg(target_os = "macos")]
            News::Notified(name) => self.notified(&name)?,
            #[cfg(target_os = "linux")]
            News::Find(id, find) => self.find(id, find),
            News::Print(id) => {
                if let Some(shown) = self.windows.get(&id) {
                    shown.view.print()?;
                }
            }
            #[cfg(not(windows))]
            News::Copied(responder) => {
                crate::clipboard::read(move |text| responder.respond(json(&text)));
            }
            #[cfg(not(windows))]
            News::Copy(text) => {
                crate::clipboard::write(&text);
            }
            News::Say(id, saying, responder) => self.say(id, &saying, responder),
            News::Title(id, title) => self.retitle(id, &title),
            News::Choose(id, choice, responder) => self.choose_files(id, &choice, responder),
            News::Update => {
                self.is_updating = true;
                self.quit();
            }
            News::Used(paths) => self.used(paths),
            News::Stay(id) => self.stay(id),
            News::Closing(id, false) => self.close(id),
            News::Close(id) => self.let_go(id),
            News::Silent(id) => self.close_silent(id),
            News::Closing(id, true) => self.ask_to_leave(id),
            news => self.hear_of_health(&news)?,
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_server_of_this_computer_is_not_the_page() {
        assert!(is_own("app://localhost/a") && is_own(WRITTEN));
        assert_eq!(is_own("http://app.localhost/a"), cfg!(windows));
        for other in [
            "http://app.localhost:8080/",
            "http://app.localhost.example.com/",
            "https://app.localhost/",
            "http://localhost/",
            "app://other/",
            "about:blank",
        ] {
            assert!(!is_own(other), "{other}");
        }
    }
}
