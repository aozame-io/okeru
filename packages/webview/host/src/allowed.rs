//! What the maker of the app has said that it uses (`--allow`). The page gets nothing else, whoever wrote what runs in it.
use wry::{PermissionKind, PermissionResponse};

pub struct Allowed(Vec<String>);
impl Allowed {
    pub fn new(names: Vec<String>) -> Self {
        Self(names)
    }
    pub fn has(&self, name: &str) -> bool {
        self.0.iter().any(|one| one == name)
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
        if self.has("notifications")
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
        let name = match kind {
            PermissionKind::Camera => "camera",
            PermissionKind::Microphone => "microphone",
            PermissionKind::DisplayCapture => "screen",
            PermissionKind::Geolocation => "location",
            PermissionKind::Notifications => "notifications",
            PermissionKind::ClipboardRead => "clipboard",
            // The person has chosen the file or the folder
            PermissionKind::FileSystemAccess => return PermissionResponse::Allow,
            _ => return PermissionResponse::Default,
        };
        if self.has(name) {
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
        let allowed = Allowed::new(vec!["camera".into()]);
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
