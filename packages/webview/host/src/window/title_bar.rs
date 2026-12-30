//! The title bar that the page paints itself (`src/page/titleBar.ts`). An app has it when its manifest asks for `window-controls-overlay`.
//! On a Mac the system leaves its three buttons over the page, and here they are put in their place. On Windows and Linux the page
//! paints them, and what it cannot do of them is done here.
#[cfg(target_os = "macos")]
#[path = "title_bar/macos.rs"]
pub mod mac;
#[cfg(windows)]
pub mod windows;
use serde::Deserialize;
use tao::window::{ResizeDirection, Window, WindowBuilder};

/// How high the bar is, in the dots of the page. 0 is no bar at all, and then there are no buttons.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq)]
#[serde(from = "f64")]
pub struct Height(f64);
impl From<f64> for Height {
    fn from(height: f64) -> Self {
        Self(height.clamp(0.0, 400.0))
    }
}
/// Where the button to fill the screen is in the web view: the left, the top, the width and the height, in the dots of the screen.
#[derive(Clone, Copy, Debug, Deserialize)]
#[cfg_attr(not(windows), expect(dead_code, reason = "only Windows has to know"))]
pub struct Button(i32, i32, i32, i32);
#[derive(Clone, Copy, Debug, Deserialize)]
pub struct Bar {
    #[cfg_attr(
        not(any(target_os = "macos", test)),
        expect(dead_code, reason = "the page puts its own buttons")
    )]
    pub height: Height,
    #[cfg_attr(not(windows), expect(dead_code, reason = "only Windows has to know"))]
    pub button: Option<Button>,
}

/// What the person has taken hold of.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Hold {
    Bar,
    North,
    NorthEast,
    East,
    SouthEast,
    South,
    SouthWest,
    West,
    NorthWest,
}
impl Hold {
    /// The window goes with the mouse until the button is let go.
    pub fn drag(self, window: &Window) {
        let way = match self {
            #[cfg(target_os = "macos")]
            Self::Bar => return mac::drag(window),
            #[cfg(not(target_os = "macos"))]
            Self::Bar => {
                // An error means that the button is not held any more
                let _ = window.drag_window();
                return;
            }
            Self::North => ResizeDirection::North,
            Self::NorthEast => ResizeDirection::NorthEast,
            Self::East => ResizeDirection::East,
            Self::SouthEast => ResizeDirection::SouthEast,
            Self::South => ResizeDirection::South,
            Self::SouthWest => ResizeDirection::SouthWest,
            Self::West => ResizeDirection::West,
            Self::NorthWest => ResizeDirection::NorthWest,
        };
        let _ = window.drag_resize_window(way);
    }
}

/// Takes away what the system would paint.
pub fn without(window: WindowBuilder) -> WindowBuilder {
    #[cfg(target_os = "macos")]
    {
        use tao::platform::macos::WindowBuilderExtMacOS;
        window
            .with_titlebar_transparent(true)
            .with_title_hidden(true)
            .with_fullsize_content_view(true)
    }
    #[cfg(not(target_os = "macos"))]
    window.with_decorations(false)
}

/// The person has clicked twice on the bar, or once on the button for it.
pub fn zoom(window: &Window) {
    #[cfg(target_os = "macos")]
    match mac::on_two_clicks().as_deref() {
        Some("None") => return,
        Some("Minimize") => return window.set_minimized(true),
        _ => {}
    }
    window.set_maximized(!window.is_maximized());
}



#[cfg(test)]
mod tests;
