//! The screens of the computer.
use serde::Serialize;
use tao::monitor::MonitorHandle;
use tao::window::Window;

/// `screens()` of `src/inPage.ts`.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Screen {
    /// As the page counts: `screen.width` of the web has the same.
    width: f64,
    height: f64,
    /// From the main screen on. One at the left of it is below 0.
    x: f64,
    y: f64,
    /// So many dots of the screen are one of the page.
    scale: f64,
    is_primary: bool,
    /// The one with the window.
    is_current: bool,
}

pub fn all(window: &Window) -> Vec<Screen> {
    let (primary, current) = (window.primary_monitor(), window.current_monitor());
    let is = |one: &MonitorHandle, other: &Option<MonitorHandle>| {
        other
            .as_ref()
            .is_some_and(|other| other.position() == one.position())
    };
    let screens = window.available_monitors().map(|one| {
        let scale = one.scale_factor();
        let size = one.size().to_logical::<f64>(scale);
        let at = one.position().to_logical::<f64>(scale);
        Screen {
            width: size.width,
            height: size.height,
            x: at.x,
            y: at.y,
            scale,
            is_primary: is(&one, &primary),
            is_current: is(&one, &current),
        }
    });
    screens.collect()
}
