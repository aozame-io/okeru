//! `okeru.json`, which `src/index.ts` wrote from the manifest of the web app.
use crate::allowed::What;
use crate::dev::DevServer;
use crate::names::{AppId, AppName};
use serde::Deserialize;

#[derive(Deserialize)]
pub struct About {
    pub id: AppId,
    pub name: AppName,
    /// Shown until the page is there: red, green and blue.
    background: Option<[u8; 3]>,
    /// The same where the system is dark.
    #[serde(rename = "backgroundDark")]
    background_dark: Option<[u8; 3]>,
    /// What the page may use, such as `camera`. All else is refused.
    pub allow: Vec<What>,
    /// Where the page comes from while the app is being made. An app that is handed out has none.
    pub dev: Option<DevServer>,
}

impl About {
    pub fn background(&self, is_dark: bool) -> Option<[u8; 3]> {
        self.background_dark.filter(|_| is_dark).or(self.background)
    }
}
