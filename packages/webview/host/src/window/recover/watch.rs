//! What tells that a page has crashed or stands still.
use std::thread;
use std::time::Duration;

use tao::event_loop::EventLoopProxy;
use tao::window::WindowId;
use wry::WebView;

#[cfg(windows)]
use crate::app::log;
use crate::window::News;

/// How long a page is left alone before it is looked at again.
const LOOKS_EVERY: Duration = Duration::from_secs(5);
/// A Mac does not say that a page hangs, so the one in front is asked now and then.
#[cfg(target_os = "macos")]
const BEAT: Duration = Duration::from_secs(10);

/// The system says when the process of the page has ended or hangs.
#[cfg(target_os = "linux")]
pub fn watch(view: &WebView, id: WindowId, news: &EventLoopProxy<News>) {
    use webkit2gtk::{WebProcessTerminationReason, WebViewExt as _};
    use wry::WebViewExtUnix as _;
    let view = view.webview();
    let tells = news.clone();
    view.connect_web_process_terminated(move |_, why| {
        // `App::renew` has ended it by the API
        if why != WebProcessTerminationReason::TerminatedByApi {
            let _ = tells.send_event(News::Crashed(id, false));
        }
    });
    let tells = news.clone();
    view.connect_is_web_process_responsive_notify(move |view| {
        if !view.is_web_process_responsive() {
            let _ = tells.send_event(News::Suspect(id));
        }
    });
}

#[cfg(windows)]
pub fn watch(view: &WebView, id: WindowId, news: &EventLoopProxy<News>) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE,
    };
    use webview2_com::ProcessFailedEventHandler;
    use wry::WebViewExtWindows as _;
    let news = news.clone();
    let handler = ProcessFailedEventHandler::create(Box::new(move |_, failed| {
        let Some(failed) = failed else {
            return Ok(());
        };
        let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
        // SAFETY: it writes into what is there.
        unsafe { failed.ProcessFailedKind(&raw mut kind)? };
        let what = match kind {
            COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED => News::Crashed(id, true),
            COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED => News::Crashed(id, false),
            COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE => News::Suspect(id),
            // Edge begins the others anew by itself
            _ => return Ok(()),
        };
        let _ = news.send_event(what);
        Ok(())
    }));
    let mut token = 0;
    // SAFETY: the web view is there, and keeps the handler.
    if let Err(error) = unsafe { view.webview().add_ProcessFailed(&handler, &raw mut token) } {
        log::failed(&error);
    }
}

/// Only `App::beat` finds out that a page hangs. That it has ended is said to what makes the web view.
#[cfg(target_os = "macos")]
pub fn beat(news: EventLoopProxy<News>) {
    thread::spawn(move || {
        while news.send_event(News::Beat).is_ok() {
            thread::sleep(BEAT);
        }
    });
}

/// It answers once it does something again.
pub(super) fn call(view: &WebView, id: WindowId, news: &EventLoopProxy<News>) {
    let news = news.clone();
    let _ = view.evaluate_script_with_callback("1", move |_| {
        let _ = news.send_event(News::Alive(id));
    });
}

pub(super) fn look_later(id: WindowId, turn: u32, news: &EventLoopProxy<News>) {
    let news = news.clone();
    thread::spawn(move || {
        thread::sleep(LOOKS_EVERY);
        let _ = news.send_event(News::Look(id, turn));
    });
}
