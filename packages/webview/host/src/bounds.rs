//! What a page does with its own window: how large it is, where it is, and whether it fills the screen.
//! All numbers are those of the page: the dots of CSS, and the frame of the window belongs to it.
use crate::placed::is_reachable;
use serde::{Deserialize, Serialize};
use tao::dpi::{LogicalPosition, LogicalSize};
use tao::window::{Fullscreen, Window};

/// The same words as `WindowState` in `src/page/system.ts`.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Normal,
    Maximized,
    Minimized,
    Fullscreen,
}
#[derive(Serialize)]
pub struct Bounds {
    state: State,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

/// How wide or high a page may make its window. What is beyond it is brought back, as browsers do.
#[derive(Clone, Copy, Deserialize)]
#[serde(from = "f64")]
pub struct Side(pub f64);
impl From<f64> for Side {
    fn from(length: f64) -> Self {
        // Smaller, nobody could take hold of it. Larger than any screen, and still no trouble to count with
        Self(length.clamp(120.0, 20_000.0))
    }
}
/// A place on the screens. It may lie before the first of them.
#[derive(Clone, Copy, Deserialize)]
#[serde(from = "f64")]
pub struct Along(pub f64);
impl From<f64> for Along {
    fn from(at: f64) -> Self {
        Self(at.clamp(-1_000_000.0, 1_000_000.0))
    }
}

/// What a page wants of its window.
pub enum Change {
    State(State),
    Size((Side, Side)),
    Place((Along, Along)),
    /// Whether it stays in front of the windows of all other apps.
    Top(bool),
}
impl Change {
    pub fn apply(&self, window: &Window) {
        match self {
            Self::State(state) => set(window, *state),
            Self::Size(size) => resize(window, *size),
            Self::Place(at) => move_to(window, *at),
            Self::Top(is_wanted) => window.set_always_on_top(*is_wanted),
        }
    }
}

/// Where a window that the page opens is to be: what `window.open()` says of it. All else is as it was when such a window closed last.
#[derive(Clone, Copy, Default, Deserialize)]
pub struct Wanted {
    pub width: Option<Side>,
    pub height: Option<Side>,
    pub left: Option<Along>,
    pub top: Option<Along>,
}
impl From<&wry::NewWindowFeatures> for Wanted {
    fn from(said: &wry::NewWindowFeatures) -> Self {
        Self {
            width: said.size.map(|size| size.width.into()),
            height: said.size.map(|size| size.height.into()),
            left: said.position.map(|at| at.x.into()),
            top: said.position.map(|at| at.y.into()),
        }
    }
}
/// How large the page is: the window without its frame.
#[cfg(not(target_os = "macos"))]
pub fn inside(window: &Window) -> LogicalSize<f64> {
    window.inner_size().to_logical(window.scale_factor())
}
/// `inner_size()` stays at what it was at first, for it asks the view that the web view has taken the place of. The frame of a Mac is only
/// the title bar, and where the inside begins is told rightly.
#[cfg(target_os = "macos")]
pub fn inside(window: &Window) -> LogicalSize<f64> {
    let scale = window.scale_factor();
    let whole: LogicalSize<f64> = window.outer_size().to_logical(scale);
    let top = |at: Result<tao::dpi::PhysicalPosition<i32>, _>| -> f64 {
        at.unwrap_or_default().to_logical::<f64>(scale).y
    };
    let bar = top(window.inner_position()) - top(window.outer_position());
    LogicalSize::new(whole.width, whole.height - bar.max(0.0))
}
#[cfg(target_os = "macos")]
fn probe(window: &Window, what: &str) {
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use tao::platform::macos::WindowExtMacOS;
    unsafe {
        let ns: *mut AnyObject = window.ns_window().cast();
        let app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
        let active: bool = msg_send![app, isActive];
        let key: bool = msg_send![ns, isKeyWindow];
        let main: bool = msg_send![ns, isMainWindow];
        let mini: bool = msg_send![ns, isMiniaturized];
        let key_window: *mut AnyObject = msg_send![app, keyWindow];
        let first: *mut AnyObject = msg_send![ns, firstResponder];
        let name = first.as_ref().map(|it| it.class().name().to_owned());
        eprintln!(
            "PROBE {what} {ns:?} active={active} key={key} main={main} mini={mini} keyWindow={key_window:?} first={name:?}"
        );
    }
}
pub fn of(window: &Window) -> Bounds {
    #[cfg(target_os = "macos")]
    probe(window, "of");
    let scale = window.scale_factor();
    let size: LogicalSize<f64> = window.outer_size().to_logical(scale);
    let at = window.outer_position().unwrap_or_default();
    let at: LogicalPosition<f64> = at.to_logical(scale);
    let state = if window.is_minimized() {
        State::Minimized
    } else if window.fullscreen().is_some() {
        State::Fullscreen
    } else if window.is_maximized() {
        State::Maximized
    } else {
        State::Normal
    };
    Bounds {
        state,
        x: at.x,
        y: at.y,
        width: size.width,
        height: size.height,
    }
}

/// Out of the bar of the system, if it is there.
fn come_up(window: &Window) {
    if window.is_minimized() {
        // While it comes up, a Mac takes no other wish for it, so this one has all: it comes up, and has the keys
        #[cfg(target_os = "macos")]
        {
            probe(window, "before");
            window.set_visible(true);
            crate::dock::come_forward();
            probe(window, "shown");
        }
        window.set_minimized(false);
        #[cfg(target_os = "macos")]
        if option_env!("OKERU_FIX") == Some("1") {
            use objc2::msg_send;
            use objc2::runtime::AnyObject;
            use tao::platform::macos::WindowExtMacOS;
            unsafe {
                let ns: *mut AnyObject = window.ns_window().cast();
                let content: *mut AnyObject = msg_send![ns, contentView];
                let all: *mut AnyObject = msg_send![content, subviews];
                let view: *mut AnyObject = msg_send![all, firstObject];
                let done: bool = msg_send![ns, makeFirstResponder: view];
                eprintln!("PROBE made {done}");
            }
            probe(window, "fixed");
        }
        // Windows may leave it behind the window that has come in its place
        #[cfg(windows)]
        window.set_focus();
    }
}
fn set(window: &Window, wanted: State) {
    if wanted == State::Minimized {
        return window.set_minimized(true);
    }
    // Each only when it is so: a system may move the window for the question alone
    come_up(window);
    let is_full = window.fullscreen().is_some();
    if is_full != (wanted == State::Fullscreen) {
        window.set_fullscreen((!is_full).then_some(Fullscreen::Borderless(None)));
    }
    let is_large = window.is_maximized();
    if wanted != State::Fullscreen && is_large != (wanted == State::Maximized) {
        window.set_maximized(!is_large);
    }
}
/// Such that it can have a size and a place of its own.
fn free(window: &Window) {
    come_up(window);
    if window.fullscreen().is_some() {
        window.set_fullscreen(None);
    }
    // To a Mac a window that fills the screen is one like all others. It would go back to its old size only after it has got the new one
    #[cfg(not(target_os = "macos"))]
    if window.is_maximized() {
        window.set_maximized(false);
    }
}

fn resize(window: &Window, (width, height): (Side, Side)) {
    free(window);
    let scale = window.scale_factor();
    let whole: LogicalSize<f64> = window.outer_size().to_logical(scale);
    let inside: LogicalSize<f64> = inside(window);
    // The frame. The system is only told how large the inside is to be
    let within = |wanted: Side, whole: f64, inside: f64| wanted.0 - (whole - inside).max(0.0);
    window.set_inner_size(LogicalSize::new(
        within(width, whole.width, inside.width),
        within(height, whole.height, inside.height),
    ));
}

/// Not to where nobody could reach the window any more.
fn move_to(window: &Window, (x, y): (Along, Along)) {
    let at = LogicalPosition::new(x.0, y.0);
    let on_screens = at.to_physical::<i32>(window.scale_factor());
    if is_reachable(on_screens.into(), window.available_monitors()) {
        free(window);
        window.set_outer_position(at);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_size_that_no_window_has_is_brought_back() {
        let sides: (Side, Side) = serde_json::from_str("[0, 1e300]").unwrap();
        assert_eq!((sides.0.0, sides.1.0), (120.0, 20_000.0));
        assert!(serde_json::from_str::<Side>("null").is_err());
    }
}
