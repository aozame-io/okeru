//! `okeru.json`, which `src/index.ts` wrote from the manifest of the web app.
use crate::allowed::What;
use crate::launch::{Kind, Links};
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
    pub kinds: Vec<Kind>,
    pub links: Vec<Links>,
    /// What is opened comes to the window that is there, and no other one opens.
    pub reuses: bool,
}
