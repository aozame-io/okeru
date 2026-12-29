//! `okeru.json`, which `src/index.ts` wrote from the manifest of the web app.
use crate::allowed::What;
use crate::dev::DevServer;
use crate::disk::Rules;
use crate::names::{AppId, AppName};
use serde::Deserialize;

#[derive(Deserialize)]
pub struct About {
    pub id: AppId,
    pub name: AppName,
    /// Shown until the page is there: red, green and blue.
    pub background: Option<[u8; 3]>,
    /// What the page may use, such as `camera`. All else is refused.
    pub allow: Vec<What>,
    /// Which folders `files` is for, besides those that the person chooses.
    #[serde(default)]
    pub files: Rules,
    /// Where the page comes from while the app is being made. An app that is handed out has none.
    pub dev: Option<DevServer>,
    /// A test chooses in place of a person. Only the copy that `@okeru/webview/test` makes for itself says so.
    #[serde(default)]
    pub test: bool,
}
