//! The view in a window: the page, and what it may do.
use std::error::Error;
use std::sync::Arc;

use tao::window::Window;
use wry::{NewWindowResponse, PageLoadEvent, WebView, WebViewBuilder};

#[cfg(windows)]
use super::ARGUMENTS;
#[cfg(target_os = "linux")]
use super::begin;
#[cfg(target_os = "macos")]
use super::inspectable;
use super::ways_of;
use crate::app::allowed;
use crate::host::Host;
use crate::names::WindowName;
use crate::window::address::in_frames;
use crate::window::bounds::Wanted;
#[cfg(not(target_os = "linux"))]
use crate::window::screen;
#[cfg(windows)]
use crate::window::title_bar;
use crate::window::{App, News, leaving};
#[cfg(not(target_os = "macos"))]
use crate::window::{recover, system};

impl App {
    /// The web view that fills the window, with the page.
    pub(in crate::window) fn view(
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
        let (titled, loaded) = (Arc::clone(host), Arc::clone(host));
        let allowed = Arc::clone(&self.allowed);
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
            use wry::WebViewBuilderExtDarwin as _;
            let crashed = Arc::clone(host);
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
            use wry::WebViewBuilderExtWindows as _;
            builder.with_additional_browser_args(ARGUMENTS)
        };
        #[cfg(target_os = "linux")]
        let view = {
            use tao::platform::unix::WindowExtUnix as _;
            use wry::{WebViewBuilderExtUnix as _, WebViewExtUnix as _};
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
        if !self.allowed.has(allowed::What::Screen) {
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
    pub(in crate::window) fn unseen(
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
