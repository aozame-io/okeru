//! `okeru.json`, which `src/index.ts` wrote from the manifest of the web app.
use serde::Deserialize;

#[derive(Deserialize)]
pub struct About {
    pub id: String,
    pub name: String,
    /// Where the picture is in the page.
    pub icon: Option<String>,
    /// Shown until the page is there: red, green and blue.
    pub background: Option<[u8; 3]>,
    /// What the page may use, such as `camera`. All else is refused.
    #[serde(default)]
    pub allow: Vec<String>,
}
