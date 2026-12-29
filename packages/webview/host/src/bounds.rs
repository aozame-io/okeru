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
pub fn of(window: &Window) -> Bounds {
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
            window.set_visible(true);
            crate::dock::come_forward();
        }
        window.set_minimized(false);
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
    // A Mac takes a second or so to leave it, and may fill the screen again when it is told more until then
    #[cfg(target_os = "macos")]
    if is_full && wanted != State::Fullscreen {
        return mac::once_left(window, wanted == State::Maximized);
    }
    // Linux does not say so of a window that fills the whole screen, though it goes back to it
    #[cfg(not(target_os = "macos"))]
    if is_full && wanted == State::Normal {
        return window.set_maximized(false);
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

#[cfg(target_os = "macos")]
mod mac {
    use block2::RcBlock;
    use dispatch2::DispatchQueue;
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use objc2_foundation::ns_string;
    use std::cell::RefCell;
    use std::ptr::{NonNull, null};
    use std::rc::Rc;
    use tao::platform::macos::WindowExtMacOS;
    use tao::window::Window;

    struct Native(Retained<AnyObject>);
    // SAFETY: it only goes from the first thread to the first thread, through the queue of that one.
    unsafe impl Send for Native {}
    impl Native {
        fn make(&self, is_large: bool) {
            // SAFETY: the first gives a yes or no, and the second takes the one who asks, or nothing. This is the first thread.
            unsafe {
                let is_so: bool = msg_send![&*self.0, isZoomed];
                let frame: objc2_foundation::NSRect = msg_send![&*self.0, frame];
                eprintln!("PROBE make zoomed={is_so} wanted={is_large} {frame:?}");
                if is_so != is_large {
                    let () = msg_send![&*self.0, zoom: null::<AnyObject>()];
                }
            }
        }
    }
    /// Makes the window as large as it should be, once it does not fill the whole screen any more.
    pub fn once_left(window: &Window, is_large: bool) {
        let native: *mut AnyObject = window.ns_window().cast();
        let held: Rc<RefCell<Option<Retained<AnyObject>>>> = Rc::default();
        let own = held.clone();
        let block = RcBlock::new(move |news: NonNull<AnyObject>| {
            // SAFETY: the notification is there while this runs, and its object is the window that it is about.
            let native: Option<Retained<AnyObject>> = unsafe { msg_send![news.as_ref(), object] };
            if let Some(native) = native.map(Native) {
                unsafe {
                    let is_so: bool = msg_send![&*native.0, isZoomed];
                    let frame: objc2_foundation::NSRect = msg_send![&*native.0, frame];
                    eprintln!("PROBE left zoomed={is_so} wanted={is_large} {frame:?}");
                }
                // tao hears of it too, and puts into the queue to go back to how large the window was. `zoom:` only changes from one to the
                // other, so this has to come after that, whoever hears of it first
                let first = DispatchQueue::main();
                first.exec_async(move || first.exec_async(move || native.make(is_large)));
            }
            if let Some(own) = own.take() {
                // SAFETY: it is what the center has given for this block, and is taken away once.
                unsafe {
                    let center: Retained<AnyObject> =
                        msg_send![class!(NSNotificationCenter), defaultCenter];
                    let () = msg_send![&*center, removeObserver: &*own];
                }
            }
        });
        // SAFETY: the window is one of ours, and lives while this runs. The center keeps the block, and gives what it is taken away by.
        let observer: Retained<AnyObject> = unsafe {
            let center: Retained<AnyObject> =
                msg_send![class!(NSNotificationCenter), defaultCenter];
            msg_send![&*center, addObserverForName: ns_string!("NSWindowDidExitFullScreenNotification"), object: native, queue: null::<AnyObject>(), usingBlock: &*block]
        };
        held.replace(Some(observer));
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
