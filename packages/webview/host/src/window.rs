//! The windows of the app, each with a web view that fills it.
use crate::asked::{Choice, Given, json};
use crate::files::Files;
use crate::host::{Host, Hosts, pass};
use crate::page::Page;
use crate::system;
use std::collections::HashMap;
use std::error::Error;
use std::path::PathBuf;
use std::sync::Arc;
use tao::dpi::LogicalSize;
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
}

struct Shown {
    window: Window,
    view: WebView,
    files: Arc<Files>,
    /// The page was asked whether it may be closed, and has not said it yet.
    is_asked: bool,
}
pub struct App {
    name: String,
    icon: Option<Icon>,
    page: Arc<Page>,
    added: String,
    news: EventLoopProxy<News>,
    /// Where the web view keeps what the page stores.
    context: WebContext,
    language: String,
    hosts: Hosts,
    windows: HashMap<WindowId, Shown>,
}

/// The page has this address in every web view; `app.localhost` is how Windows writes it.
const ADDRESS: &str = "app://localhost/";
const ON_WINDOWS: &str = "http://app.localhost/";

/// What the web view of a window is called where requests come in.
fn name_of(id: WindowId) -> String {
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

impl App {
    pub fn new(
        id: &str,
        name: String,
        icon: Option<Icon>,
        page: Arc<Page>,
        added: String,
        news: EventLoopProxy<News>,
    ) -> Result<Self, Box<dyn Error>> {
        Ok(Self {
            context: WebContext::new(Some(system::kept_in(id)?)),
            language: system::language(),
            name,
            icon,
            page,
            added,
            news,
            hosts: Hosts::default(),
            windows: HashMap::new(),
        })
    }
    pub fn is_done(&self) -> bool {
        self.windows.is_empty()
    }
    pub fn open(
        &mut self,
        events: &EventLoopWindowTarget<News>,
        file: Option<PathBuf>,
    ) -> Result<(), Box<dyn Error>> {
        let window = WindowBuilder::new()
            .with_title(&self.name)
            .with_window_icon(self.icon.clone())
            .with_inner_size(LogicalSize::new(1280.0, 800.0));
        // Windows has another one for the taskbar
        #[cfg(windows)]
        let window = window.with_taskbar_icon(self.icon.clone());
        let window = window.build(events)?;
        let id = window.id();
        let files = Arc::new(Files::default());
        let host = Arc::new(Host {
            id,
            page: self.page.clone(),
            files: files.clone(),
            launched: file,
            pass: pass(),
            news: self.news.clone(),
        });
        let added = of_page_itself(&format!("const PASS = \"{}\";\n{}", host.pass, self.added));
        let titled = host.clone();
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
            .with_devtools(cfg!(debug_assertions))
            .with_document_title_changed_handler(move |title| titled.tell(News::Title(id, title)))
            // The window shows its own page, and the browser all others
            .with_navigation_handler(|address| {
                let stays =
                    is_own(&address) || address == "about:blank" || address == "about:srcdoc";
                if !stays {
                    system::visit(&address);
                }
                stays
            })
            .with_new_window_req_handler(|address, _| {
                system::visit(&address);
                NewWindowResponse::Deny
            })
            .with_url(ADDRESS);
        #[cfg(target_os = "linux")]
        let view = {
            use tao::platform::unix::WindowExtUnix;
            use wry::WebViewBuilderExtUnix;
            builder.build_gtk(window.default_vbox().ok_or("the window has no room")?)?
        };
        #[cfg(not(target_os = "linux"))]
        let view = builder.build(&window)?;
        let shown = Shown {
            window,
            view,
            files,
            is_asked: false,
        };
        self.windows.insert(id, shown);
        Ok(())
    }
    /// Asks the page first. A second press closes the window of a page that does not answer.
    pub fn ask_to_close(&mut self, id: WindowId) {
        let Some(shown) = self.windows.get_mut(&id) else {
            return;
        };
        let is_silent = std::mem::replace(&mut shown.is_asked, true);
        if is_silent || shown.view.evaluate_script("okeruMayClose()").is_err() {
            self.close(id);
        }
    }
    fn close(&mut self, id: WindowId) {
        self.windows.remove(&id);
        self.hosts.remove(&name_of(id));
    }
    pub fn hear(&mut self, news: News) {
        match news {
            News::Title(id, title) => {
                if let Some(shown) = self.windows.get(&id) {
                    let title = if title.is_empty() { &self.name } else { &title };
                    shown.window.set_title(title);
                }
            }
            News::Choose(id, choice, responder) => {
                let Some(shown) = self.windows.get(&id) else {
                    return;
                };
                let paths = system::choose(&shown.window, &choice);
                let files = shown.files.clone();
                system::wait(paths, move |paths| {
                    let given = paths.iter().map(|path| Given::new(&files, path));
                    responder.respond(json(&given.collect::<Vec<_>>()));
                });
            }
            News::Closing(id, false) | News::Close(id) => self.close(id),
            News::Closing(id, true) => {
                let Some(shown) = self.windows.get_mut(&id) else {
                    return;
                };
                shown.is_asked = false;
                let leaves = system::may_leave(&shown.window, &self.name, &self.language);
                let news = self.news.clone();
                system::wait(leaves, move |leaves| {
                    if leaves {
                        let _ = news.send_event(News::Close(id));
                    }
                });
            }
        }
    }
}

/// Without these a Mac has no keys for the clipboard, nor to quit.
#[cfg(target_os = "macos")]
pub fn menu() -> Result<muda::Menu, Box<dyn Error>> {
    use muda::{Menu, PredefinedMenuItem as Item, Submenu};
    let app = Submenu::with_items("App", true, &[&Item::hide(None), &Item::quit(None)])?;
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
