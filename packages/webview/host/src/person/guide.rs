//! Stands beside the settings of a Mac while the person is there to allow something: a frame around their window, and next to it what to
//! do. It covers nothing of them, takes no clicks, and goes as soon as the person has allowed it. Where exactly the switch is, only an
//! app that is allowed to read other apps could find out, which is what the person is only being asked for.
//!
//! The steps are those of the versions that are known. A newer one may have others, and then nothing is shown: wrong steps are worse.
#[cfg(target_os = "macos")]
#[path = "guide/macos.rs"]
mod shown;

use serde::Deserialize;
#[cfg(target_os = "macos")]
pub use shown::{Begun, Guide, later};

#[cfg(any(target_os = "macos", test))]
use crate::app::texts::{Text, Texts};
#[cfg(any(target_os = "macos", test))]
use crate::names::AppName;
use crate::names::{Color, GuideText};

/// What the app may change.
#[derive(Default, Deserialize)]
#[cfg_attr(
    not(target_os = "macos"),
    expect(dead_code, reason = "only a Mac shows it")
)]
pub struct Look {
    #[serde(default)]
    pub color: Option<Color>,
    /// Said before the steps.
    #[serde(default)]
    pub text: Option<GuideText>,
}

/// What to do in the settings, by the version of what macOS is built on: 22.0 is that of macOS 13, and 26.3 that of 27.3.
#[cfg(any(target_os = "macos", test))]
fn steps(version: (u32, u32), name: &AppName, texts: &Texts) -> Option<String> {
    let text = match version {
        (22..=25, _) | (26, 0..=2) => Text::TurnOn,
        (26, 3) => Text::AddApp,
        _ => return None,
    };
    Some(texts.say_of(text, name))
}

/// Left, top, width and height, from the top left corner of the first screen.
#[cfg(any(target_os = "macos", test))]
#[derive(Clone, Copy, Debug, PartialEq)]
struct Place {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

/// Between the frame and the text.
#[cfg(any(target_os = "macos", test))]
const APART: f64 = 12.0;

#[cfg(any(target_os = "macos", test))]
impl Place {
    fn is_in(self, other: Self) -> bool {
        self.x >= other.x
            && self.y >= other.y
            && self.x + self.width <= other.x + other.width
            && self.y + self.height <= other.y + other.height
    }

    /// Where something of this size stands beside it: at the right, at the left, under it or over it, wherever a screen has room.
    fn beside(self, (width, height): (f64, f64), screens: &[Self]) -> Option<Self> {
        let at = |x, y| Self {
            x,
            y,
            width,
            height,
        };
        [
            at(self.x + self.width + APART, self.y),
            at(self.x - APART - width, self.y),
            at(self.x, self.y + self.height + APART),
            at(self.x, self.y - APART - height),
        ]
        .into_iter()
        .find(|place| screens.iter().any(|screen| place.is_in(*screen)))
    }
}

#[cfg(test)]
mod tests;
