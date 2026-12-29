//! The windows of the app, each with a web view that fills it.
use crate::about::About;
use crate::allowed::{self, Allowed};
use crate::asked::{Answer, Choice, Given, Pass, Saying, failed, json};
use crate::badge::{Mark, Marks};
use crate::bounds::{self, Change, Wanted};
use crate::files::Files;
use crate::host::{Host, Hosts};
use crate::icon;
use crate::menus::{self, Chosen, Item, Role, Shared, Shortcut, Tray, What};
use crate::names::{AppName, WindowName};
use crate::page::Page;
use crate::placed::{Kind, Placed};
use crate::system;
use crate::title_bar::{self, Bar, Hold};
#[cfg(target_os = "macos")]
use objc2::{rc::Retained, runtime::AnyObject};
use std::collections::HashMap;
#[cfg(target_os = "macos")]
use std::collections::VecDeque;
use std::error::Error;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tao::event_loop::{EventLoopProxy, EventLoopWindowTarget};
#[cfg(windows)]
use tao::platform::windows::WindowBuilderExtWindows;
use tao::window::{Fullscreen, Icon, Window, WindowBuilder, WindowId};
#[cfg(target_os = "macos")]
use wry::WebViewExtMacOS;
use wry::{NewWindowResponse, RequestAsyncResponder, WebContext, WebView, WebViewBuilder};

/// What has to be done on the first thread, where the windows are.
pub enum News {
    Title(WindowId, String),
    Choose(WindowId, Choice, RequestAsyncResponder),
    /// The page has said whether it would lose something.
    Closing(WindowId, bool),
    Close(WindowId),
    /// The person wants to go on with it.
    Stay(WindowId),
    AskToClose(WindowId),
    /// `alert` or `confirm`.
    Say(WindowId, Saying, RequestAsyncResponder),
    Print(WindowId),
    /// The person clicked on this notification.
    #[cfg(target_os = "macos")]
    Notified(crate::notified::Name),
    /// What is in the clipboard.
    #[cfg(not(windows))]
    Copied(RequestAsyncResponder),
    #[cfg(not(windows))]
    Copy(String),
    /// The page of this window opens another one for a page of the app.
    Open(WindowId, String, Wanted),
    /// The app was opened again, with these files.
    #[cfg(target_os = "linux")]
    Launch(Vec<PathBuf>),
    /// From the menu or the Dock of a Mac.
    #[cfg(target_os = "macos")]
    Quit,
    /// The web view that was closed first may go now.
    #[cfg(target_os = "macos")]
    LetGo,
    SetMenu(WindowId, Vec<Item>, RequestAsyncResponder),
    SetTray(WindowId, Option<Tray>, RequestAsyncResponder),
    /// Whether the desktop has taken it: the one that was made as this one.
    #[cfg(target_os = "linux")]
    LookAtTray(u32),
    SetShortcuts(WindowId, Vec<Shortcut>, RequestAsyncResponder),
    /// In a menu, by the picture beside the clock or by a key.
    Chosen(Chosen),
    Show(WindowId),
    Hide(WindowId),
    Bounds(WindowId, RequestAsyncResponder),
    Change(WindowId, Change),
    Mark(WindowId, Mark),
    Bar(WindowId, Bar, RequestAsyncResponder),
    Hold(WindowId, Hold),
    Zoom(WindowId),
    /// The mouse is on the button that the page has painted, or has left it.
    #[cfg(windows)]
    Over(WindowId, bool),
}

/// What a new window begins with.
pub enum Begin {
    Page,
    File(PathBuf),
    /// And how many dots of the screen one of the page has that opened it.
    Address(String, Wanted, f64),
}
impl Begin {
    /// The file that the page is given, where it is, and what is said of its window.
    fn parts(self) -> (Option<PathBuf>, String, Wanted, f64) {
        match self {
            Self::Page => (None, ADDRESS.to_owned(), Wanted::default(), 1.0),
            Self::File(path) => (Some(path), ADDRESS.to_owned(), Wanted::default(), 1.0),
            Self::Address(address, wanted, scale) => (None, address, wanted, scale),
        }
    }
}
impl From<Option<PathBuf>> for Begin {
    fn from(path: Option<PathBuf>) -> Self {
        path.map_or(Self::Page, Self::File)
    }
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
#[cfg(target_os = "macos")]
const LINGERS: Duration = Duration::from_secs(1);

struct Shown {
    kind: Kind,
    /// The windows are counted: one with a lower number was there before.
    number: u64,
    window: Window,
    view: WebView,
    files: Arc<Files>,
    closing: Closing,
    menu: Option<muda::Menu>,
    #[cfg(windows)]
    unseen: Option<title_bar::windows::Both>,
}
pub struct App {
    name: AppName,
    icon: Option<Icon>,
    beside: PathBuf,
    page: Arc<Page>,
    added: String,
    allowed: Arc<Allowed>,
    news: EventLoopProxy<News>,
    /// Where the web view keeps what the page stores.
    context: WebContext,
    language: String,
    hosts: Hosts,
    windows: HashMap<WindowId, Shown>,
    count: u64,
    /// All windows are to close, and where they are is kept already.
    is_leaving: bool,
    /// The web views of windows that have just closed.
    #[cfg(target_os = "macos")]
    leaving: VecDeque<Retained<AnyObject>>,
    /// Where the app stores things.
    folder: PathBuf,
    about: Arc<About>,
    /// The first window is not shown: the person has only logged in.
    pub is_hidden: bool,
    shared: Shared,
    marks: Marks,
    /// The one that is there while no window has asked for another.
    #[cfg(target_os = "macos")]
    menu: muda::Menu,
    background: Option<[u8; 3]>,
}

/// The page has this address in every web view; `app.localhost` is how Windows writes it.
const ADDRESS: &str = "app://localhost/";
const ON_WINDOWS: &str = "http://app.localhost/";

/// Windows runs what is added in every frame of the page, also in those of other sites. They must not come to know the word in it.
fn of_page_itself(script: &str) -> String {
    format!("if (window === window.top) {{ (() => {{ {script}\n}})(); }}")
}
/// Whether it is a page of the app.
pub fn is_own(address: &str) -> bool {
    [ADDRESS, ON_WINDOWS]
        .iter()
        .any(|own| address.starts_with(own))
}

fn kind_of(address: &str) -> Kind {
    let mut own = [ADDRESS, ON_WINDOWS].into_iter();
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

/// The window shows its own page, and the browser all others.
fn stays(address: &str) -> bool {
    let stays = is_own(address) || address == "about:blank" || address == "about:srcdoc";
    if !stays {
        system::visit(address);
    }
    stays
}

fn answered(said: Result<(), String>) -> Answer {
    match said {
        Ok(()) => json(&()),
        Err(error) => failed(&std::io::Error::other(error)),
    }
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
        Ok(Self {
            context: WebContext::new(Some(folder.clone())),
            language: system::language(),
            icon: icon::beside(beside),
            beside: beside.to_owned(),
            name: about.name.clone(),
            background: about.background,
            page,
            added,
            allowed: Arc::new(Allowed::new(about.allow.clone())),
            news,
            hosts: Hosts::default(),
            windows: HashMap::new(),
            count: 0,
            is_leaving: false,
            #[cfg(target_os = "macos")]
            leaving: VecDeque::new(),
            folder,
            about: Arc::new(about),
            is_hidden: false,
            shared: Shared::default(),
            marks: Marks::default(),
            #[cfg(target_os = "macos")]
            menu: menus::menu(&[], &WindowName::given(""))?,
        })
    }
    pub fn is_done(&self) -> bool {
        self.windows.is_empty()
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
    fn window(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        placed: &Placed,
        background: Option<[u8; 3]>,
    ) -> Result<Window, Box<dyn Error>> {
        let mut window = WindowBuilder::new()
            .with_title(self.name.as_ref())
            .with_window_icon(self.icon.clone())
            .with_inner_size(placed.size())
            .with_maximized(placed.is_maximized())
            .with_transparent(self.allowed.has(allowed::What::Transparent))
            .with_visible(!std::mem::take(&mut self.is_hidden));
        if let Some(at) = placed.position(events.available_monitors()) {
            window = window.with_position(at);
        }
        if let Some([red, green, blue]) = background {
            window = window.with_background_color((red, green, blue, 255));
        }
        if self.about.overlay {
            window = title_bar::without(window);
        }
        // Windows has another one for the taskbar
        #[cfg(windows)]
        let window = window.with_taskbar_icon(self.icon.clone());
        Ok(window.build(events)?)
    }
    pub fn open(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        begin: Begin,
    ) -> Result<(), Box<dyn Error>> {
        let (file, address, wanted, scale) = begin.parts();
        let kind = kind_of(&address);
        let placed = self.place_for(&kind).with(wanted, scale);
        let is_clear = self.allowed.has(allowed::What::Transparent);
        // It would lie before what is behind the window
        let background = self.background.filter(|_| !is_clear);
        let window = self.window(events, &placed, background)?;
        let id = window.id();
        let files = Arc::new(Files::default());
        let host = Arc::new(Host {
            id,
            page: self.page.clone(),
            files: files.clone(),
            launched: file,
            pass: Pass::new(),
            about: self.about.clone(),
            allowed: self.allowed.clone(),
            news: self.news.clone(),
        });
        let added = of_page_itself(&format!(
            "const PASS = \"{}\", SYSTEM = \"{}\", ALLOWED = {}, OVERLAY = {};\n{}",
            host.pass.word(),
            std::env::consts::OS,
            self.allowed.names(),
            self.about.overlay,
            self.added
        ));
        let titled = host.clone();
        let allowed = self.allowed.clone();
        let opening = host.clone();
        let name = WindowName::from(id);
        self.hosts.add(name.clone(), host);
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
        let builder = builder
            .with_initialization_script_for_main_only(added, true)
            .with_clipboard(true)
            .with_permission_handler(move |kind| allowed.answer(kind))
            .with_devtools(cfg!(debug_assertions) || self.about.dev.is_some())
            .with_document_title_changed_handler(move |title| titled.tell(News::Title(id, title)))
            .with_navigation_handler(|address| stays(&address))
            .with_new_window_req_handler(move |address, said| {
                if is_own(&address) {
                    opening.tell(News::Open(id, address, Wanted::from(&said)));
                } else {
                    system::visit(&address);
                }
                NewWindowResponse::Deny
            })
            .with_hotkeys_zoom(true)
            .with_transparent(is_clear)
            .with_url(address);
        // On a Mac it would need what is not public there, and the window has it already
        #[cfg(not(target_os = "macos"))]
        let builder = match background {
            Some([red, green, blue]) => builder.with_background_color((red, green, blue, 255)),
            None => builder,
        };
        #[cfg(target_os = "linux")]
        let view = {
            use tao::platform::unix::WindowExtUnix;
            use wry::WebViewBuilderExtUnix;
            let view = builder.build_gtk(window.default_vbox().ok_or("the window has no room")?)?;
            system::as_elsewhere(&view, &window, &self.name, &self.allowed);
            view
        };
        #[cfg(not(target_os = "linux"))]
        let view = builder.build(&window)?;
        self.count += 1;
        #[cfg(target_os = "macos")]
        if self.about.dev.is_some() {
            inspectable(&view);
        }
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
            view,
            files,
            closing: Closing::No,
            menu: None,
            #[cfg(windows)]
            unseen,
        };
        self.windows.insert(id, shown);
        Ok(())
    }
    /// The person closes this window. That also has to work when the page hangs, so it is closed when the page is still silent.
    pub fn close_by_hand(&mut self, id: WindowId) {
        if let Some(shown) = self.windows.get(&id)
            && self.shared.stays
            && self.windows.len() == 1
        {
            shown.window.set_visible(false);
            return;
        }
        let closing = self.windows.get(&id).map(|shown| &shown.closing);
        if matches!(closing, Some(Closing::PageIsAsked(since)) if since.elapsed() > SILENT) {
            self.close(id);
        } else {
            self.ask_to_close(id);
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
        if shown.view.evaluate_script("okeruMayClose()").is_err() {
            self.close(id);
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
                // Its place is that of the title bar, which the page paints. The keys go on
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
            return Ok(());
        };
        let file = match &tray.icon {
            Some(address) => self.file(address.as_ref()).ok(),
            None => icon::file_beside(&self.beside),
        };
        let picture = file.and_then(|file| icon::dots(&file));
        self.shared.set_tray(&tray, &id.into(), picture, &self.news)
    }
    pub fn show_all(&self) {
        for id in self.windows.keys() {
            self.show(*id);
        }
    }
    fn show(&self, id: WindowId) {
        if let Some(shown) = self.windows.get(&id) {
            shown.window.set_visible(true);
            shown.window.set_minimized(false);
            shown.window.set_focus();
        }
    }
    fn named(&self, name: &WindowName) -> Option<WindowId> {
        let mut all = self.windows.keys().copied();
        all.find(|id| WindowName::from(*id) == *name)
    }
    fn choose(&mut self, chosen: Chosen) -> Result<(), Box<dyn Error>> {
        let Chosen::Of(name, what) = chosen else {
            self.quit();
            return Ok(());
        };
        let Some(id) = self.named(&name) else {
            return Ok(());
        };
        match what {
            What::Does(Role::Quit) => self.quit(),
            What::Does(Role::Close) => self.ask_to_close(id),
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
        self.shared.forget(&id.into(), &self.news);
        if let Some(shown) = self.windows.remove(&id) {
            if !self.is_leaving {
                self.keep_place(&shown);
            }
            #[cfg(target_os = "macos")]
            self.linger(&shown.view);
        }
        self.hosts.remove(&id.into());
        if self.marks.forget(id) {
            self.show_marks();
        }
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
        let paths = system::choose(&shown.window, choice);
        let files = shown.files.clone();
        system::wait(paths, move |paths| {
            let given = paths.iter().map(|path| Given::new(&files, path));
            responder.respond(json(&given.collect::<Vec<_>>()));
        });
    }
    /// The person has started the app again.
    #[cfg(target_os = "linux")]
    fn launch(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        paths: Vec<PathBuf>,
    ) -> Result<(), Box<dyn Error>> {
        if !paths.is_empty() {
            for path in paths {
                self.open(events, Begin::File(path))?;
            }
            return Ok(());
        }
        // The person looks for the window that was closed, and wants no other
        if self.windows.len() == 1 && self.windows.values().all(|one| !one.window.is_visible()) {
            self.show_all();
            return Ok(());
        }
        self.open(events, Begin::Page)
    }
    fn say(&self, id: WindowId, saying: &Saying, responder: RequestAsyncResponder) {
        if let Some(shown) = self.windows.get(&id) {
            let said = system::say(&shown.window, &self.name, &saying.text, saying.asks);
            system::wait(said, move |agreed| responder.respond(json(&agreed)));
        }
    }
    fn retitle(&self, id: WindowId, title: &str) {
        if let Some(shown) = self.windows.get(&id) {
            let own = self.name.as_ref();
            shown
                .window
                .set_title(if title.is_empty() { own } else { title });
        }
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
                self.open(events, Begin::Address(address, wanted, scale))?;
            }
            #[cfg(target_os = "linux")]
            News::Launch(paths) => self.launch(events, paths)?,
            #[cfg(target_os = "macos")]
            News::Quit => self.quit(),
            #[cfg(target_os = "macos")]
            News::LetGo => drop(self.leaving.pop_front()),
            News::SetMenu(id, items, responder) => {
                let said = self.set_menu(id, &items).map_err(|error| error.to_string());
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
            News::Chosen(chosen) => self.choose(chosen)?,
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
            News::Copy(text) => crate::clipboard::write(&text),
            News::Say(id, saying, responder) => self.say(id, &saying, responder),
            News::Title(id, title) => self.retitle(id, &title),
            News::Choose(id, choice, responder) => self.choose_files(id, &choice, responder),
            News::Stay(id) => {
                self.is_leaving = false;
                if let Some(shown) = self.windows.get_mut(&id) {
                    shown.closing = Closing::No;
                }
            }
            News::Closing(id, false) | News::Close(id) => self.close(id),
            News::Closing(id, true) => self.ask_to_leave(id),
        }
        Ok(())
    }
}
