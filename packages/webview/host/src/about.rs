//! `okeru.json`, which `src/index.ts` wrote from the manifest of the web app.
use crate::allowed::What;
use crate::dev::DevServer;
use crate::launch::{Kind, Links};
use crate::names::{AppId, AppName, AppVersion, Argument, CommandName, PageAddress, ServiceType};
use crate::update::Source;
use serde::Deserialize;

#[derive(Deserialize)]
pub struct About {
    pub id: AppId,
    pub name: AppName,
    /// Shown until the page is there: red, green and blue.
    pub background: Option<[u8; 3]>,
    /// The page paints the title bar itself.
    #[serde(default)]
    pub overlay: bool,
    /// What the page may use, such as `camera`. All else is refused.
    pub allow: Vec<What>,
    /// The commands that the page may run without `AnyCommand`: the program, and all that it is told.
    #[serde(default)]
    pub runs: Vec<Vec<Argument>>,
    /// What opens the app in a terminal, once the person wants it.
    pub command: Option<CommandName>,
    pub kinds: Vec<Kind>,
    pub links: Vec<Links>,
    /// What is opened comes to the window that is there, and no other one opens.
    pub reuses: bool,
    /// What it may look for on the network.
    #[serde(default)]
    pub services: Vec<ServiceType>,
    pub version: AppVersion,
    /// Where newer versions are. Without it, the app never asks for one.
    pub update: Option<Source>,
    /// Where the page comes from while the app is being made. An app that is handed out has none.
    pub dev: Option<DevServer>,
    /// What the menu of its icon has, from `shortcuts` of the manifest.
    #[serde(default)]
    pub shortcuts: Vec<Shortcut>,
    /// What the app has in the menu of a file.
    #[serde(default, rename = "fileMenu")]
    pub file_menu: Vec<FileMenu>,
    /// Whether a program of whoever makes the app lies beside this one (`helper.rs`).
    #[serde(default)]
    pub helper: bool,
}
#[derive(Clone, Deserialize)]
pub struct Shortcut {
    #[cfg_attr(
        target_os = "linux",
        expect(dead_code, reason = "the menu there is in a file of the installer")
    )]
    pub name: AppName,
    /// It begins with a slash.
    pub url: PageAddress,
}
/// The rest of it is for the installer and for `Info.plist`.
#[derive(Deserialize)]
pub struct FileMenu {
    pub url: PageAddress,
}
impl About {
    /// Whether the app may be opened there. Any program can open the app with an address, and only these are made for that.
    pub fn has_page(&self, address: &str) -> bool {
        self.shortcuts
            .iter()
            .any(|shortcut| shortcut.url.as_ref() == address)
    }
}
