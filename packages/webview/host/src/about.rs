//! `okeru.json`, which `src/index.ts` wrote from the manifest of the web app.
use crate::allowed::What;
use crate::dev::DevServer;
use crate::names::{AppId, AppName, AppVersion};
use crate::update::Source;
use serde::Deserialize;

#[derive(Deserialize)]
pub struct About {
    pub id: AppId,
    pub name: AppName,
    /// Shown until the page is there: red, green and blue.
    pub background: Option<[u8; 3]>,
    /// What the page may use, such as `camera`. All else is refused.
    pub allow: Vec<What>,
    pub version: AppVersion,
    /// Where newer versions are. Without it, the app never asks for one.
    pub update: Option<Source>,
    /// Where the page comes from while the app is being made. An app that is handed out has none.
    pub dev: Option<DevServer>,
}
