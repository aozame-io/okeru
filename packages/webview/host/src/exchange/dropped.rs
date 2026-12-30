//! Where the person has let go of what they dragged out of a page, such as a tab. The web views do not say it well: the place that the one
//! of Linux gives with `dragend` is wrong by where the window lies, and none says whether the person has pressed Escape.
#[cfg(target_os = "linux")]
use gtk::gdk;
use tao::window::Window;

/// Whether a button of the mouse is still down. With Escape the drag has ended while it is, and else because it is not.
#[cfg(target_os = "linux")]
fn is_held(window: &Window) -> bool {
    use gtk::gdk::ModifierType;
    use gtk::prelude::*;
    use tao::platform::unix::WindowExtUnix as _;
    let own = window.gtk_window().window();
    let pointer = gdk::Display::default()
        .and_then(|display| display.default_seat())
        .and_then(|seat| seat.pointer());
    let (Some(own), Some(pointer)) = (own, pointer) else {
        return false;
    };
    let (_, _, _, down) = own.device_position(&pointer);
    down.intersects(ModifierType::BUTTON1_MASK | ModifierType::BUTTON3_MASK)
}

#[cfg(windows)]
fn is_held(_: &Window) -> bool {
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetAsyncKeyState(key: i32) -> i16;
    }
    // The left button and the right one, which people with the left hand may have changed
    [1, 2].into_iter().any(|button| {
        // SAFETY: it only reads whether a key is down, and takes any number.
        let state = unsafe { GetAsyncKeyState(button) };
        state < 0
    })
}

#[cfg(target_os = "macos")]
fn is_held(_: &Window) -> bool {
    use objc2::{class, msg_send};
    // SAFETY: `+[NSEvent pressedMouseButtons]` takes nothing, and gives an `NSUInteger`.
    let down: usize = unsafe { msg_send![class!(NSEvent), pressedMouseButtons] };
    down != 0
}

/// Wayland tells no app where its windows or the mouse are.
#[cfg(target_os = "linux")]
fn is_told(window: &Window) -> bool {
    use gtk::prelude::*;
    use tao::platform::unix::WindowExtUnix as _;
    let display = window.gtk_window().display();
    !display.type_().name().contains("Wayland")
}

#[cfg(not(target_os = "linux"))]
fn is_told(_: &Window) -> bool {
    true
}

/// On a Mac each screen has dots of its own size, and only what is counted without them fits together.
fn counted(at: f64, scale: f64) -> f64 {
    if cfg!(target_os = "macos") {
        at / scale
    } else {
        at
    }
}

pub(super) fn is_over(window: &Window, at: (f64, f64)) -> bool {
    let Ok(from) = window.outer_position() else {
        return false;
    };
    let scale = window.scale_factor();
    let size = window.outer_size();
    let inside = |at: f64, from: i32, length: u32| {
        let from = counted(f64::from(from), scale);
        (from..from + counted(f64::from(length), scale)).contains(&at)
    };
    window.is_visible()
        && !window.is_minimized()
        && inside(at.0, from.x, size.width)
        && inside(at.1, from.y, size.height)
}

/// What the page is told.
pub enum Dropped {
    /// Here, counted as the page counts.
    At(f64, f64),
    /// Over a window of the app, or the person has given it up.
    Nowhere,
    /// The system does not say.
    Unknown,
}

impl Dropped {
    pub fn of<'a>(window: &Window, mut all: impl Iterator<Item = &'a Window>) -> Self {
        if !is_told(window) {
            return Self::Unknown;
        }
        let Ok(at) = window.cursor_position() else {
            return Self::Unknown;
        };
        // The mouse is counted in the dots of the first screen there
        let first = window
            .primary_monitor()
            .map_or(1.0, |one| one.scale_factor());
        let at = (counted(at.x, first), counted(at.y, first));
        if is_held(window) || all.any(|one| is_over(one, at)) {
            return Self::Nowhere;
        }
        let scale = if cfg!(target_os = "macos") {
            1.0
        } else {
            window.scale_factor()
        };
        Self::At(at.0 / scale, at.1 / scale)
    }

    /// `[left, top]`, `[]` where nobody knows, and else nothing.
    pub fn told(&self) -> Option<Vec<f64>> {
        match self {
            Self::At(left, top) => Some(vec![left.round(), top.round()]),
            Self::Unknown => Some(vec![]),
            Self::Nowhere => None,
        }
    }
}
