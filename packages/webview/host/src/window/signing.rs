//! Signing in at a service (`src/page/signIn.ts`): its page is in the browser, and a link leads back to the page that waits for it.
use std::error::Error;

use tao::window::WindowId;

use super::{App, system};
use crate::app::launch::{Launch, Links, page_for_link};
use crate::host::asked::SignIn;
use crate::names::BackLink;

/// The page that waits, and how its link begins.
pub(super) struct Signing {
    window: WindowId,
    back: BackLink,
}

/// Any page in a browser can open a link. Only the one that is waited for is kept from going its usual way.
fn is_awaited(all: &[Links], back: &BackLink, link: &str) -> bool {
    let back = back.as_ref();
    let start = link.get(..back.len());
    start.is_some_and(|start| start.eq_ignore_ascii_case(back))
        && page_for_link(all, link).is_some()
}

impl App {
    /// There is one browser, so whoever waited before waits no longer.
    pub(super) fn sign_in(&mut self, window: WindowId, wanted: SignIn) {
        let SignIn { address, back } = wanted;
        let before = self.signing.replace(Signing { window, back });
        if let Some(before) = before.filter(|before| before.window != window)
            && let Some(shown) = self.windows.get(&before.window)
        {
            // The page may be on its way to another one
            let _ = shown.view.evaluate_script("okeruSignedIn(null)");
        }
        system::visit(address.as_ref());
    }

    /// Takes the link out of what the app was opened with, and gives it to the page. Whether there was one.
    pub(super) fn signed_in(&mut self, launch: &mut Launch) -> Result<bool, Box<dyn Error>> {
        // A window that was closed waits no longer
        let is_there = |one: &mut Signing| self.windows.contains_key(&one.window);
        let Some(signing) = self.signing.take_if(is_there) else {
            self.signing = None;
            return Ok(false);
        };
        let is_it = |link: &String| is_awaited(&self.about.links, &signing.back, link);
        let Some(at) = launch.links.iter().position(is_it) else {
            self.signing = Some(signing);
            return Ok(false);
        };
        let link = launch.links.remove(at);
        self.show(signing.window);
        if let Some(shown) = self.windows.get(&signing.window) {
            let link = serde_json::to_string(&link)?;
            shown
                .view
                .evaluate_script(&format!("okeruSignedIn({link})"))?;
        }
        Ok(true)
    }
}

#[cfg(test)]
mod tests;
