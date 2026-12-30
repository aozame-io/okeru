//! The hosts of all windows.
use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use wry::RequestAsyncResponder;
use wry::http::{Request, StatusCode};

use super::answer::refused;
use super::{Host, workers};
use crate::names::WindowName;

/// The hosts of all windows, by the name of the web view that asks.
#[derive(Clone, Default)]
pub struct Hosts(Arc<Mutex<HashMap<WindowName, Arc<Host>>>>);
impl Hosts {
    fn all(&self) -> MutexGuard<'_, HashMap<WindowName, Arc<Host>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
    pub fn add(&self, name: WindowName, host: Arc<Host>) {
        self.all().insert(name, host);
    }
    pub fn remove(&self, name: &WindowName) {
        let host = self.all().remove(name);
        // Nobody is there any more to see what they do
        if let Some(host) = host {
            host.programs.close();
            host.fetches.stop_all();
            // This is the thread of all windows, and the helper may just begin
            workers::run(move || {
                if let Some(links) = &host.links {
                    host.linked.close(links);
                }
            });
        }
    }
    pub fn answer(&self, name: &str, request: Request<Vec<u8>>, responder: RequestAsyncResponder) {
        let host = self.all().get(&WindowName::given(name)).cloned();
        match host {
            Some(host) => host.answer(request, responder),
            // The window has closed
            None => responder.respond(refused(StatusCode::NOT_FOUND)),
        }
    }
}
