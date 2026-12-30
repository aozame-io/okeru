//! What the icon of the app says in the Dock or the taskbar: a number on it, and how far something has come.
//! The number is that of the app, whichever window has said it. Only Windows has a bar for each window.
use serde::Deserialize;
use tao::window::WindowId;
#[cfg(not(target_os = "linux"))]
use tao::window::{ProgressBarState, ProgressState, Window};

#[cfg(target_os = "linux")]
use crate::names::AppId;

/// How many things wait for the person. On Windows it is in the picture.
#[cfg(not(windows))]
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(from = "u64")]
pub struct Count(u32);
#[cfg(not(windows))]
impl From<u64> for Count {
    fn from(count: u64) -> Self {
        Self(u32::try_from(count).unwrap_or(u32::MAX))
    }
}
/// From nothing (0) to all (1).
#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(from = "f64")]
pub struct Part(f64);
impl From<f64> for Part {
    fn from(part: f64) -> Self {
        Self(part.clamp(0.0, 1.0))
    }
}
/// The mark on the icon in the taskbar of Windows, which shows only pictures. The page draws it (`src/page/badge.ts`).
#[cfg(windows)]
#[derive(Deserialize)]
#[serde(try_from = "Vec<u8>")]
pub struct Picture(tao::window::Icon);
#[cfg(windows)]
impl TryFrom<Vec<u8>> for Picture {
    type Error = String;
    fn try_from(dots: Vec<u8>) -> Result<Self, String> {
        const SIDE: u32 = 32;
        let icon = tao::window::Icon::from_rgba(dots, SIDE, SIDE);
        icon.map(Self).map_err(|error| error.to_string())
    }
}

#[derive(Deserialize)]
pub struct Badge {
    /// Without it there is only a dot.
    #[cfg(not(windows))]
    count: Option<Count>,
    #[cfg(windows)]
    picture: Option<Picture>,
}

/// What the page wants of the icon.
pub enum Mark {
    Badge(Option<Badge>),
    Progress(Option<Part>),
}

/// What all windows have said of the icon.
#[derive(Default)]
pub struct Marks {
    badge: Option<Badge>,
    /// The window that has spoken last is the last one.
    running: Vec<(WindowId, Part)>,
}
impl Marks {
    pub fn hear(&mut self, from: WindowId, mark: Mark) {
        match mark {
            Mark::Badge(badge) => self.badge = badge,
            Mark::Progress(part) => {
                self.forget(from);
                self.running.extend(part.map(|part| (from, part)));
            }
        }
    }
    /// The window has closed, or nothing runs in it any more. Gives whether something ran.
    pub fn forget(&mut self, id: WindowId) -> bool {
        let before = self.running.len();
        self.running.retain(|(of, _)| *of != id);
        self.running.len() < before
    }
    #[cfg(not(windows))]
    fn latest(&self) -> Option<Part> {
        self.running.last().map(|(_, part)| *part)
    }
    /// Windows forgets it when the button in the taskbar goes away, as it does with a hidden window.
    #[cfg(windows)]
    pub fn show(&self, window: &Window) {
        use tao::platform::windows::WindowExtWindows;
        let badge = self.badge.as_ref().and_then(|badge| badge.picture.as_ref());
        window.set_overlay_icon(badge.map(|Picture(icon)| icon));
        let own = self.running.iter().find(|(of, _)| *of == window.id());
        window.set_progress_bar(bar(own.map(|(_, part)| *part)));
    }
    /// Any window will do: there is one icon in the Dock.
    #[cfg(target_os = "macos")]
    pub fn show(&self, window: &Window) {
        use tao::platform::macos::WindowExtMacOS;
        let label = self.badge.as_ref().map(|badge| {
            let count = badge.count.map(|Count(count)| count.to_string());
            count.unwrap_or_else(|| "•".into())
        });
        window.set_badge_label(label);
        window.set_progress_bar(bar(self.latest()));
    }
    /// The docks of Linux listen to this, and find the icon by the name of the file that the installer has put there: that of Ubuntu,
    /// Dash to Dock and Plasma. The others do not know it, and nothing happens. `tao` asks a library for it that only does it on Unity.
    #[cfg(target_os = "linux")]
    pub fn show(&self, id: &AppId) {
        use gtk::gio::{BusType, Cancellable, bus_get_sync};
        let Ok(bus) = bus_get_sync(BusType::Session, Cancellable::NONE) else {
            return;
        };
        // An error means that nobody can hear it
        let _ = bus.emit_signal(
            None,
            "/com/canonical/unity/launcherentry/1",
            "com.canonical.Unity.LauncherEntry",
            "Update",
            Some(&self.said(id)),
        );
    }
    #[cfg(target_os = "linux")]
    fn said(&self, id: &AppId) -> gtk::glib::Variant {
        use gtk::glib::VariantDict;
        use gtk::glib::prelude::ToVariant;
        let says = VariantDict::new(None);
        // A dock has no dot, so a badge without a number is a 1
        let count = self.badge.as_ref().map(|badge| badge.count);
        let count = count.map(|count| count.map_or(1, |Count(count)| count));
        says.insert("count", i64::from(count.unwrap_or_default()));
        says.insert("count-visible", count.is_some());
        let part = self.latest();
        says.insert("progress", part.map_or(0.0, |Part(part)| part));
        says.insert("progress-visible", part.is_some());
        let name = format!("application://{}.desktop", id.as_ref());
        gtk::glib::Variant::tuple_from_iter([name.to_variant(), says.end()])
    }
}
#[cfg(not(target_os = "linux"))]
fn bar(part: Option<Part>) -> ProgressBarState {
    #[expect(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "a part is from 0 to 1"
    )]
    let progress = part.map(|Part(part)| (part * 100.0).round() as u64);
    ProgressBarState {
        state: Some(part.map_or(ProgressState::None, |_| ProgressState::Normal)),
        progress,
        desktop_filename: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_too_much_is_brought_back() {
        let part: Part = serde_json::from_str("7.5").unwrap();
        assert_eq!(part, Part(1.0));
        #[cfg(not(windows))]
        serde_json::from_str::<Count>("-1").unwrap_err();
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn a_dock_understands_what_it_hears() {
        let id = "io.example.app".to_owned().try_into().unwrap();
        let badge = Some(Badge { count: None });
        let marks = Marks {
            badge,
            running: vec![],
        };
        let said = marks.said(&id);
        assert_eq!(said.type_().as_str(), "(sa{sv})");
        assert_eq!(
            said.child_get::<String>(0),
            "application://io.example.app.desktop"
        );
        let says = gtk::glib::VariantDict::new(Some(&said.child_value(1)));
        assert_eq!(says.lookup::<i64>("count"), Ok(Some(1)));
        assert_eq!(says.lookup::<bool>("progress-visible"), Ok(Some(false)));
    }
}
