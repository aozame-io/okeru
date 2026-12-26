//! Where the window was when it was closed, so that it is there again the next time.
use crate::files::write_beside;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tao::dpi::{LogicalSize, PhysicalPosition};
use tao::monitor::MonitorHandle;
use tao::window::Window;

/// Larger than any screen, and still no trouble to count with.
const MOST: f64 = 20_000.0;
/// Smaller than this, nobody could take hold of it.
const LEAST: f64 = 120.0;

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Placed {
    width: f64,
    height: f64,
    /// Nothing where the system does not tell (Wayland).
    at: Option<(i32, i32)>,
    maximized: bool,
}
impl Default for Placed {
    fn default() -> Self {
        Self {
            width: 1280.0,
            height: 800.0,
            at: None,
            maximized: false,
        }
    }
}
impl Placed {
    fn file(folder: &Path) -> PathBuf {
        folder.join("window.json")
    }
    /// What was kept, or the size of a first window when there is nothing of use.
    pub fn read(folder: &Path) -> Self {
        let text = std::fs::read(Self::file(folder)).unwrap_or_default();
        let kept: Self = serde_json::from_slice(&text).unwrap_or_default();
        let fits = |length: f64| (LEAST..=MOST).contains(&length);
        if fits(kept.width) && fits(kept.height) {
            kept
        } else {
            Self::default()
        }
    }
    /// It is no loss worth a word when this fails.
    pub fn keep(&self, folder: &Path) {
        let _ = std::fs::create_dir_all(folder);
        if let Ok(text) = serde_json::to_vec(self) {
            let _ = write_beside(&Self::file(folder), &text);
        }
    }
    /// `before`: a window that fills the screen goes back to this size.
    pub fn of(window: &Window, before: &Self) -> Self {
        if window.is_maximized() || window.fullscreen().is_some() {
            return Self {
                maximized: window.is_maximized(),
                ..before.clone()
            };
        }
        let size: LogicalSize<f64> = window.inner_size().to_logical(window.scale_factor());
        Self {
            width: size.width,
            height: size.height,
            at: window.outer_position().ok().map(|at| (at.x, at.y)),
            maximized: false,
        }
    }
    pub fn size(&self) -> LogicalSize<f64> {
        LogicalSize::new(self.width, self.height)
    }
    pub fn is_maximized(&self) -> bool {
        self.maximized
    }
    /// Nothing when that screen is not there any more.
    pub fn position(
        &self,
        mut screens: impl Iterator<Item = MonitorHandle>,
    ) -> Option<PhysicalPosition<i32>> {
        let at = self.at?;
        screens
            .any(|screen| {
                let (from, size) = (screen.position(), screen.size());
                is_within(at, (from.x, from.y), (size.width, size.height))
            })
            .then(|| at.into())
    }
    /// Another window is not to hide the one that is there.
    pub fn beside(&self) -> Self {
        Self {
            at: self.at.map(|(x, y)| (x + 32, y + 32)),
            maximized: false,
            ..self.clone()
        }
    }
}
/// Whether the bar at the top of a window at `at` can be reached. A window may lie a little out of the screen.
fn is_within(at: (i32, i32), from: (i32, i32), size: (u32, u32)) -> bool {
    let inside = |at: i32, from: i32, length: u32, before: i64, after: i64| {
        let (at, from) = (i64::from(at), i64::from(from));
        at >= from - before && at <= from + i64::from(length) - after
    };
    inside(at.0, from.0, size.0, 100, 100) && inside(at.1, from.1, size.1, 10, 50)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_is_kept_and_what_makes_no_sense_is_not_used() {
        let folder =
            std::env::temp_dir().join(format!("okeru-webview-placed-{}", std::process::id()));
        assert_eq!(Placed::read(&folder), Placed::default());
        let placed = Placed {
            width: 640.0,
            height: 480.0,
            at: Some((-20, 40)),
            maximized: true,
        };
        placed.keep(&folder);
        assert_eq!(Placed::read(&folder), placed);
        for text in [
            "",
            "{}",
            r#"{"width":0,"height":480,"at":null,"maximized":false}"#,
        ] {
            std::fs::write(Placed::file(&folder), text).unwrap();
            assert_eq!(Placed::read(&folder), Placed::default(), "{text}");
        }
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_window_that_nobody_could_reach_is_not_put_there() {
        let screen = |at| is_within(at, (0, 0), (1920, 1080));
        assert!(screen((0, 0)) && screen((-8, 0)) && screen((1800, 1000)));
        assert!(!screen((1900, 0)) && !screen((0, 1070)) && !screen((0, -400)));
        assert!(is_within((-1500, 20), (-1920, 0), (1920, 1080)));
        assert!(!is_within((i32::MIN, i32::MAX), (0, 0), (1920, 1080)));
    }
}
