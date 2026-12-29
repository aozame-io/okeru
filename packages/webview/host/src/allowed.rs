//! What the maker of the app has said that it uses (`--allow`). The page gets nothing else, whoever wrote what runs in it.
use serde::{Deserialize, Serialize};
use wry::{PermissionKind, PermissionResponse};

/// The same words as `ALLOWABLE` in `src/about.ts`.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum What {
    /// Any program of the computer, and terminals (`programs/`).
    AnyCommand,
    /// A number on the icon of the app, and how far something has come.
    Badge,
    Awake,
    Apps,
    Bluetooth,
    Camera,
    Clipboard,
    Files,
    Identity,
    Idle,
    Device,
    Load,
    Location,
    Login,
    Microphone,
    Network,
    Notifications,
    Paste,
    Power,
    Screen,
    Secrets,
    Shortcuts,
    /// To stay in front of the windows of other apps.
    Top,
    /// `SharedArrayBuffer`, by which WebAssembly runs in several threads.
    Threads,
    /// What lies behind the window is seen where the page paints nothing.
    Transparent,
    Tray,
    Usb,
}

pub struct Allowed(Vec<What>);
impl Allowed {
    pub fn new(what: Vec<What>) -> Self {
        Self(what)
    }
    pub fn has(&self, what: What) -> bool {
        self.0.contains(&what)
    }
    /// As a page can read it.
    pub fn names(&self) -> String {
        serde_json::to_string(&self.0).unwrap_or_else(|_| "[]".into())
    }
    /// The web view of Linux forgets each time what it was allowed, and an app would offer to turn its notifications on again.
    #[cfg(target_os = "linux")]
    pub fn tell(&self, view: &wry::WebView) {
        use webkit2gtk::{SecurityOrigin, WebContextExt, WebViewExt};
        use wry::WebViewExtUnix;
        if self.has(What::Notifications)
            && let Some(context) = view.webview().context()
        {
            context.connect_initialize_notification_permissions(|context| {
                let own = SecurityOrigin::for_uri("app://localhost");
                context.initialize_notification_permissions(&[&own], &[]);
            });
        }
    }
    /// The web view asks when a page wants to use one. The person is asked by a Mac itself, and can take it back in the settings of
    /// each system, as for any app.
    pub fn answer(&self, kind: PermissionKind) -> PermissionResponse {
        let what = match kind {
            PermissionKind::Camera => What::Camera,
            PermissionKind::Microphone => What::Microphone,
            PermissionKind::DisplayCapture => What::Screen,
            PermissionKind::Geolocation => What::Location,
            PermissionKind::Notifications => What::Notifications,
            PermissionKind::ClipboardRead => What::Clipboard,
            // The person has chosen the file or the folder
            PermissionKind::FileSystemAccess => return PermissionResponse::Allow,
            _ => return PermissionResponse::Default,
        };
        if self.has(what) {
            PermissionResponse::Allow
        } else {
            PermissionResponse::Deny
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_what_was_said_is_allowed() {
        let allowed = Allowed::new(vec![What::Camera]);
        assert!(matches!(
            allowed.answer(PermissionKind::Camera),
            PermissionResponse::Allow
        ));
        assert!(matches!(
            allowed.answer(PermissionKind::Microphone),
            PermissionResponse::Deny
        ));
    }
}
