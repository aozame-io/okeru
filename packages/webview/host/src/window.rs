//! The windows of the app, each with a web view that fills it.
use crate::about::About;
use crate::allowed::Allowed;
use crate::asked::{Choice, Given, Saying, json};
use crate::files::Files;
use crate::host::{Host, Hosts, pass};
use crate::icon;
use crate::page::Page;
use crate::placed::Placed;
use crate::system;
use std::collections::HashMap;
use std::error::Error;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tao::event_loop::{EventLoopProxy, EventLoopWindowTarget};
#[cfg(windows)]
use tao::platform::windows::WindowBuilderExtWindows;
use tao::window::{Icon, Window, WindowBuilder, WindowId};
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
    /// The person clicked on this notification. Before its id stands the name of the window.
    #[cfg(target_os = "macos")]
    Notified(String),
    /// What is in the clipboard.
    #[cfg(not(windows))]
    Copied(RequestAsyncResponder),
    #[cfg(not(windows))]
    Copy(String),
    /// Another window for a page of the app.
    Open(String),
    /// The app was opened again, with these files.
    #[cfg(target_os = "linux")]
    Launch(Vec<PathBuf>),
    /// From the menu or the Dock of a Mac.
    #[cfg(target_os = "macos")]
    Quit,
}

/// What a new window begins with.
pub enum Begin {
    Page,
    File(PathBuf),
    Address(String),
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

struct Shown {
    window: Window,
    view: WebView,
    files: Arc<Files>,
    closing: Closing,
}
pub struct App {
    name: String,
    icon: Option<Icon>,
    page: Arc<Page>,
    added: String,
    allowed: Arc<Allowed>,
    news: EventLoopProxy<News>,
    /// Where the web view keeps what the page stores.
    context: WebContext,
    language: String,
    hosts: Hosts,
    windows: HashMap<WindowId, Shown>,
    /// Where the app stores things.
    folder: PathBuf,
    placed: Placed,
    background: Option<[u8; 3]>,
}

/// The page has this address in every web view; `app.localhost` is how Windows writes it.
const ADDRESS: &str = "app://localhost/";
const ON_WINDOWS: &str = "http://app.localhost/";

/// What the web view of a window is called where requests come in.
pub fn name_of(id: WindowId) -> String {
    format!("{id:?}")
}
/// Windows runs what is added in every frame of the page, also in those of other sites. They must not come to know the word in it.
fn of_page_itself(script: &str) -> String {
    format!("if (window === window.top) {{ (() => {{ {script}\n}})(); }}")
}
fn is_own(address: &str) -> bool {
    [ADDRESS, ON_WINDOWS]
        .iter()
        .any(|own| address.starts_with(own))
}

/// The window shows its own page, and the browser all others.
fn stays(address: &str) -> bool {
    let stays = is_own(address) || address == "about:blank" || address == "about:srcdoc";
    if !stays {
        system::visit(address);
    }
    stays
}

impl App {
    pub fn new(
        about: About,
        page: Arc<Page>,
        added: String,
        news: EventLoopProxy<News>,
    ) -> Result<Self, Box<dyn Error>> {
        let folder = system::kept_in(&about.id)?;
        // A Mac takes the picture from the app
        let icon = about.icon.filter(|_| cfg!(not(target_os = "macos")));
        Ok(Self {
            context: WebContext::new(Some(folder.clone())),
            language: system::language(),
            icon: icon.and_then(|icon| icon::from_page(&page, &icon)),
            name: about.name,
            background: about.background,
            page,
            added,
            allowed: Arc::new(Allowed::new(about.allow)),
            news,
            hosts: Hosts::default(),
            windows: HashMap::new(),
            placed: Placed::read(&folder),
            folder,
        })
    }
    pub fn is_done(&self) -> bool {
        self.windows.is_empty()
    }
    pub fn open(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        begin: Begin,
    ) -> Result<(), Box<dyn Error>> {
        let other = self.windows.values().next();
        let placed = other.map_or_else(
            || self.placed.clone(),
            |other| Placed::of(&other.window, &self.placed).beside(),
        );
        let mut window = WindowBuilder::new()
            .with_title(&self.name)
            .with_window_icon(self.icon.clone())
            .with_inner_size(placed.size())
            .with_maximized(placed.is_maximized());
        if let Some(at) = placed.position(events.available_monitors()) {
            window = window.with_position(at);
        }
        if let Some([red, green, blue]) = self.background {
            window = window.with_background_color((red, green, blue, 255));
        }
        // Windows has another one for the taskbar
        #[cfg(windows)]
        let window = window.with_taskbar_icon(self.icon.clone());
        let window = window.build(events)?;
        let id = window.id();
        let (file, address) = match begin {
            Begin::Page => (None, ADDRESS.to_owned()),
            Begin::File(path) => (Some(path), ADDRESS.to_owned()),
            Begin::Address(address) => (None, address),
        };
        let files = Arc::new(Files::default());
        let host = Arc::new(Host {
            id,
            page: self.page.clone(),
            files: files.clone(),
            launched: file,
            pass: pass(),
            #[cfg(not(windows))]
            allowed: self.allowed.clone(),
            news: self.news.clone(),
        });
        let added = of_page_itself(&format!(
            "const PASS = \"{}\", SYSTEM = \"{}\", ALLOWED = {};\n{}",
            host.pass,
            std::env::consts::OS,
            self.allowed.names(),
            self.added
        ));
        let titled = host.clone();
        let allowed = self.allowed.clone();
        let opening = host.clone();
        let name = name_of(id);
        self.hosts.add(name.clone(), host);
        // On Linux the first window takes the requests of all, for they share the context
        let is_taken = self.context.is_custom_protocol_registered("app");
        let mut builder = WebViewBuilder::new_with_web_context(&mut self.context).with_id(&name);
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
            .with_devtools(cfg!(debug_assertions))
            .with_document_title_changed_handler(move |title| titled.tell(News::Title(id, title)))
            .with_navigation_handler(|address| stays(&address))
            .with_new_window_req_handler(move |address, _| {
                if is_own(&address) {
                    opening.tell(News::Open(address));
                } else {
                    system::visit(&address);
                }
                NewWindowResponse::Deny
            })
            .with_hotkeys_zoom(true)
            .with_url(address);
        // On a Mac it would need what is not public there, and the window has it already
        #[cfg(not(target_os = "macos"))]
        let builder = match self.background {
            Some([red, green, blue]) => builder.with_background_color((red, green, blue, 255)),
            None => builder,
        };
        #[cfg(target_os = "linux")]
        let view = {
            use tao::platform::unix::WindowExtUnix;
            use wry::WebViewBuilderExtUnix;
            let view = builder.build_gtk(window.default_vbox().ok_or("the window has no room")?)?;
            crate::drag::tell(&view);
            self.allowed.tell(&view);
            view
        };
        #[cfg(not(target_os = "linux"))]
        let view = builder.build(&window)?;
        let shown = Shown {
            window,
            view,
            files,
            closing: Closing::No,
        };
        self.windows.insert(id, shown);
        Ok(())
    }
    /// The person closes this window. That also has to work when the page hangs, so it is closed when the page is still silent.
    pub fn close_by_hand(&mut self, id: WindowId) {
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
    #[cfg(target_os = "macos")]
    fn quit(&mut self) {
        let all: Vec<_> = self.windows.keys().copied().collect();
        for id in all {
            self.ask_to_close(id);
        }
    }
    fn close(&mut self, id: WindowId) {
        if let Some(shown) = self.windows.remove(&id) {
            self.placed = Placed::of(&shown.window, &self.placed);
            self.placed.keep(&self.folder);
        }
        self.hosts.remove(&name_of(id));
    }
    pub fn hear(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        news: News,
    ) -> Result<(), Box<dyn Error>> {
        match news {
            News::Open(address) => self.open(events, Begin::Address(address))?,
            #[cfg(target_os = "linux")]
            News::Launch(paths) if paths.is_empty() => self.open(events, Begin::Page)?,
            #[cfg(target_os = "linux")]
            News::Launch(paths) => {
                for path in paths {
                    self.open(events, Begin::File(path))?;
                }
            }
            #[cfg(target_os = "macos")]
            News::Quit => self.quit(),
            News::AskToClose(id) => self.ask_to_close(id),
            #[cfg(target_os = "macos")]
            News::Notified(id) => {
                let (name, id) = id.rsplit_once(' ').unwrap_or_default();
                let shown = self.windows.iter().find(|(id, _)| name_of(**id) == name);
                if let Some((_, shown)) = shown {
                    shown.window.set_focus();
                    let id = serde_json::to_string(id)?;
                    shown
                        .view
                        .evaluate_script(&format!("okeruNotified({id})"))?;
                }
            }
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
            News::Say(id, saying, responder) => {
                if let Some(shown) = self.windows.get(&id) {
                    let said = system::say(&shown.window, &self.name, &saying.text, saying.asks);
                    system::wait(said, move |agreed| responder.respond(json(&agreed)));
                }
            }
            News::Title(id, title) => {
                if let Some(shown) = self.windows.get(&id) {
                    let title = if title.is_empty() { &self.name } else { &title };
                    shown.window.set_title(title);
                }
            }
            News::Choose(id, choice, responder) => {
                let Some(shown) = self.windows.get(&id) else {
                    return Ok(());
                };
                let paths = system::choose(&shown.window, &choice);
                let files = shown.files.clone();
                system::wait(paths, move |paths| {
                    let given = paths.iter().map(|path| Given::new(&files, path));
                    responder.respond(json(&given.collect::<Vec<_>>()));
                });
            }
            News::Stay(id) => {
                if let Some(shown) = self.windows.get_mut(&id) {
                    shown.closing = Closing::No;
                }
            }
            News::Closing(id, false) | News::Close(id) => self.close(id),
            News::Closing(id, true) => {
                let Some(shown) = self.windows.get_mut(&id) else {
                    return Ok(());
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
        Ok(())
    }
}

/// Without these a Mac has no keys for the clipboard, nor to quit.
#[cfg(target_os = "macos")]
pub fn menu(news: EventLoopProxy<News>) -> Result<muda::Menu, Box<dyn Error>> {
    use muda::{Menu, MenuEvent, MenuItem, PredefinedMenuItem as Item, Submenu};
    // The one that the system has ends the app without asking the pages, and what is not saved would be lost
    let quit = MenuItem::with_id("quit", "Quit", true, Some("CmdOrCtrl+Q".parse()?));
    MenuEvent::set_event_handler(Some(std::sync::Arc::new(move |event: MenuEvent| {
        if event.id() == "quit" {
            let _ = news.send_event(News::Quit);
        }
    })));
    let app = Submenu::with_items("App", true, &[&Item::hide(None), &quit])?;
    let edit = [
        &Item::cut(None),
        &Item::copy(None),
        &Item::paste(None),
        &Item::select_all(None),
    ];
    let edit = Submenu::with_items(
        "Edit",
        true,
        &edit.map(|item| item as &dyn muda::IsMenuItem),
    )?;
    let window = Submenu::with_items(
        "Window",
        true,
        &[&Item::minimize(None), &Item::close_window(None)],
    )?;
    let menu = Menu::with_items(&[&app, &edit, &window])?;
    menu.init_for_nsapp();
    Ok(menu)
}
