//! Where the window was when it was closed, so that it is there again the next time.
use crate::bounds::{Side, Wanted};
use crate::files::write_beside;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use tao::dpi::{LogicalPosition, LogicalSize, PhysicalPosition};
use tao::monitor::MonitorHandle;
use tao::window::Window;

/// How wide or high a window is.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(try_from = "f64", into = "f64")]
struct Length(f64);
impl Length {
    /// Larger than any screen, and still no trouble to count with.
    const MOST: f64 = 20_000.0;
    /// Smaller than this, nobody could take hold of it.
    const LEAST: f64 = 120.0;
}
impl TryFrom<f64> for Length {
    type Error = &'static str;
    fn try_from(length: f64) -> Result<Self, Self::Error> {
        let fits = (Self::LEAST..=Self::MOST).contains(&length);
        fits.then_some(Self(length))
            .ok_or("no window has this size")
    }
}
impl From<Side> for Length {
    fn from(side: Side) -> Self {
        Self(side.0)
    }
}
impl From<Length> for f64 {
    fn from(length: Length) -> Self {
        length.0
    }
}
/// A place on the screens. It may lie before the first of them.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(try_from = "i32", into = "i32")]
struct Spot(i32);
impl Spot {
    const MOST: i32 = 1_000_000;
    fn near(at: i32) -> Self {
        Self(at.clamp(-Self::MOST, Self::MOST))
    }
}
impl TryFrom<i32> for Spot {
    type Error = &'static str;
    fn try_from(spot: i32) -> Result<Self, Self::Error> {
        let fits = (-Self::MOST..=Self::MOST).contains(&spot);
        fits.then_some(Self(spot)).ok_or("no screen is there")
    }
}
impl From<Spot> for i32 {
    fn from(spot: Spot) -> Self {
        spot.0
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Placed {
    width: Length,
    height: Length,
    /// Nothing where the system does not tell (Wayland).
    at: Option<(Spot, Spot)>,
    maximized: bool,
}
impl Default for Placed {
    fn default() -> Self {
        Self {
            width: Length(1280.0),
            height: Length(800.0),
            at: None,
            maximized: false,
        }
    }
}
/// Which windows are put to the same place: those that begin with the same page of the app. Such as `settings.html`, and nothing for the
/// first page.
#[derive(Clone, Debug, Default, Deserialize, Eq, Ord, PartialEq, PartialOrd, Serialize)]
pub struct Kind(String);
impl Kind {
    /// `path`: from the root of the app.
    pub fn of(path: &str) -> Self {
        let page = path.split(['?', '#']).next().unwrap_or_default();
        Self(if page == "index.html" { "" } else { page }.to_owned())
    }
}
/// An app has only a few pages that open so. One that makes up addresses does not fill the file.
const MOST_KINDS: usize = 100;
impl Placed {
    fn file(folder: &Path) -> PathBuf {
        folder.join("window.json")
    }
    /// The windows of all other pages. The first page has a file of its own, as it had before there were others.
    fn others(folder: &Path) -> BTreeMap<Kind, Self> {
        let text = std::fs::read(Self::file_of_others(folder)).unwrap_or_default();
        serde_json::from_slice(&text).unwrap_or_default()
    }
    fn file_of_others(folder: &Path) -> PathBuf {
        folder.join("windows.json")
    }
    /// What was kept, if there is something of use.
    pub fn read(folder: &Path, kind: &Kind) -> Option<Self> {
        if *kind != Kind::default() {
            return Self::others(folder).remove(kind);
        }
        let text = std::fs::read(Self::file(folder)).ok()?;
        serde_json::from_slice(&text).ok()
    }
    /// It is no loss worth a word when this fails.
    pub fn keep(self, folder: &Path, kind: &Kind) {
        let _ = std::fs::create_dir_all(folder);
        let (file, text) = if *kind == Kind::default() {
            (Self::file(folder), serde_json::to_vec(&self))
        } else {
            // Read just before it is written: on Windows the app may be open twice
            let mut others = Self::others(folder);
            if !others.contains_key(kind) && others.len() >= MOST_KINDS {
                return;
            }
            others.insert(kind.clone(), self);
            (Self::file_of_others(folder), serde_json::to_vec(&others))
        };
        if let Ok(text) = text {
            let _ = write_beside(&file, &text);
        }
    }
    /// `scale`: how many dots of the screen one of the page has that said so.
    pub fn with(self, wanted: Wanted, scale: f64) -> Self {
        let on_screens = |at: f64| LogicalPosition::new(at, at).to_physical::<i32>(scale).x;
        let is_sized = wanted.width.is_some() || wanted.height.is_some();
        let (x, y) = self.at.unwrap_or((Spot(0), Spot(0)));
        let is_placed = wanted.left.is_some() || wanted.top.is_some();
        let at = is_placed.then(|| {
            (
                wanted.left.map_or(x, |left| Spot::near(on_screens(left.0))),
                wanted.top.map_or(y, |top| Spot::near(on_screens(top.0))),
            )
        });
        Self {
            width: wanted.width.map_or(self.width, Into::into),
            height: wanted.height.map_or(self.height, Into::into),
            at: at.or(self.at),
            maximized: self.maximized && !is_sized && !is_placed,
        }
    }
    /// `before`: a window that fills the screen goes back to this size, and one that is only in the bar of Windows to this place.
    pub fn of(window: &Window, before: &Self) -> Self {
        if window.is_maximized() || window.fullscreen().is_some() {
            return Self {
                maximized: window.is_maximized(),
                ..before.clone()
            };
        }
        let size: LogicalSize<f64> = window.inner_size().to_logical(window.scale_factor());
        let (Ok(width), Ok(height)) = (size.width.try_into(), size.height.try_into()) else {
            return before.clone();
        };
        let at = window.outer_position().ok();
        Self {
            width,
            height,
            at: at.and_then(|at| Some((at.x.try_into().ok()?, at.y.try_into().ok()?))),
            maximized: false,
        }
    }
    pub fn size(&self) -> LogicalSize<f64> {
        LogicalSize::new(self.width.0, self.height.0)
    }
    pub fn is_maximized(&self) -> bool {
        self.maximized
    }
    /// Nothing when that screen is not there any more.
    pub fn position(
        &self,
        screens: impl Iterator<Item = MonitorHandle>,
    ) -> Option<PhysicalPosition<i32>> {
        let at = self.at.map(|(x, y)| (x.0, y.0))?;
        is_reachable(at, screens).then(|| at.into())
    }
    /// Another window is not to hide the one that is there.
    pub fn beside(&self) -> Self {
        Self {
            at: self.at.map(|(x, y)| (Spot(x.0 + 32), Spot(y.0 + 32))),
            maximized: false,
            ..self.clone()
        }
    }
}
/// Whether a window at `at` is on any of the screens.
pub fn is_reachable(at: (i32, i32), mut screens: impl Iterator<Item = MonitorHandle>) -> bool {
    screens.any(|screen| {
        let (from, size) = (screen.position(), screen.size());
        is_within(at, (from.x, from.y), (size.width, size.height))
    })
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
        let (first, other) = (Kind::of("index.html#a"), Kind::of("settings.html?a=1"));
        assert_eq!(Kind::of(""), first);
        assert_eq!(Placed::read(&folder, &first), None);
        assert_eq!(Placed::read(&folder, &other), None);
        let placed = Placed {
            width: Length(640.0),
            height: Length(480.0),
            at: Some((Spot(-20), Spot(40))),
            maximized: true,
        };
        placed.clone().keep(&folder, &first);
        assert_eq!(Placed::read(&folder, &first), Some(placed.clone()));
        let small = Placed {
            maximized: false,
            ..placed.clone()
        };
        small.clone().keep(&folder, &other);
        assert_eq!(Placed::read(&folder, &first), Some(placed));
        assert_eq!(Placed::read(&folder, &other), Some(small));
        for text in [
            "",
            "{}",
            r#"{"width":0,"height":480,"at":null,"maximized":false}"#,
            r#"{"width":640,"height":480,"at":[2147483647,0],"maximized":false}"#,
        ] {
            std::fs::write(Placed::file(&folder), text).unwrap();
            assert_eq!(Placed::read(&folder, &first), None, "{text}");
        }
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn what_the_page_wants_goes_before_what_was_kept() {
        let kept = Placed {
            at: Some((Spot(10), Spot(20))),
            maximized: true,
            ..Placed::default()
        };
        assert_eq!(kept.clone().with(Wanted::default(), 2.0), kept);
        let wanted = serde_json::from_str(r#"{"width":400,"left":100}"#).unwrap();
        let placed = kept.with(wanted, 2.0);
        assert_eq!(placed.size(), LogicalSize::new(400.0, 800.0));
        assert_eq!(placed.at, Some((Spot(200), Spot(20))));
        assert!(!placed.is_maximized());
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
