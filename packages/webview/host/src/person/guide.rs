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
fn steps(version: (u32, u32), language: &str, name: &str) -> Option<String> {
    let is_split = match version {
        (22..=25, _) | (26, 0..=2) => false,
        (26, 3) => true,
        _ => return None,
    };
    Some(match (language.get(..2), is_split) {
        (Some("ja"), false) => format!(
            "1. 一覧から「{name}」を探します。無ければ、＋をクリックして追加します\n2. 右側のスイッチをオンにします\n3. 確認を求められたら、Mac のパスワードを入力します"
        ),
        (Some("ja"), true) => format!(
            "1. ＋をクリックして「{name}」を追加します\n2. 許可するアプリの範囲を選びます\n3. 確認画面の内容を読んで進み、Mac のパスワードを入力します"
        ),
        (Some("zh"), false) => format!(
            "1. 在列表中找到“{name}”。如果没有，请点按＋添加\n2. 打开右侧的开关\n3. 如果需要确认，请输入 Mac 的密码"
        ),
        (Some("zh"), true) => format!(
            "1. 点按＋，添加“{name}”\n2. 选择允许的 App 范围\n3. 阅读确认内容后继续，并输入 Mac 的密码"
        ),
        (_, false) => format!(
            "1. Find “{name}” in the list, or add it with + when it is not there\n2. Turn on the switch beside it\n3. If you are asked, enter the password of your Mac"
        ),
        (_, true) => format!(
            "1. Click + and add “{name}”\n2. Choose which apps you allow it for\n3. Read what you are asked, go on, and enter the password of your Mac"
        ),
    })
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
