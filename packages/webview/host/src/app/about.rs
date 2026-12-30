//! `okeru.json`, which `src/index.ts` wrote from the manifest of the web app.
use std::collections::BTreeMap;
use std::error::Error;
use std::path::Path;
use std::{fs, mem};

use serde::Deserialize;

use crate::app::allowed::What;
use crate::app::languages::best_of;
use crate::app::launch::{Kind, Links};
use crate::app::texts::{Given, Texts};
use crate::app::update::Source;
use crate::files::disk::Rules;
use crate::host::connect::Rule;
use crate::host::dev::DevServer;
use crate::names::{
    AppId, AppName, AppVersion, Argument, CommandName, Language, PageAddress, ServiceType,
};
use crate::programs::helper::Speaks;
use crate::window::system;

#[expect(
    clippy::struct_excessive_bools,
    reason = "each is one line of okeru.json, and none depends on another"
)]
#[derive(Deserialize)]
pub struct About {
    pub id: AppId,
    /// In the language of the system, once `speak` was called.
    pub name: AppName,
    /// What it is called in other languages.
    #[serde(default)]
    names: Names,
    /// The language that `name` and those of the shortcuts are in, if the manifest says one.
    #[serde(default)]
    lang: Language,
    /// What the window says in other words, or in more languages.
    #[serde(default)]
    texts: Given,
    /// Shown until the page is there: red, green and blue.
    background: Option<[u8; 3]>,
    /// The page paints the title bar itself.
    #[serde(default)]
    pub overlay: bool,
    /// On a Mac the page gets the click that brings its window to the front.
    #[serde(default, rename = "clickThrough")]
    pub click_through: bool,
    /// The same where the system is dark.
    #[serde(rename = "backgroundDark")]
    background_dark: Option<[u8; 3]>,
    /// What the page may use, such as `camera`. All else is refused.
    pub allow: Vec<What>,
    /// The commands that the page may run without `AnyCommand`: the program, and all that it is told.
    #[serde(default)]
    pub runs: Vec<Vec<Argument>>,
    /// Which folders `files` is for, besides those that the person chooses.
    #[serde(default)]
    pub files: Rules,
    /// Where the page may connect to, by itself or by way of the window.
    #[serde(default)]
    pub connect: Vec<Rule>,
    /// The sites that open in a window of their own, and not in the browser (`sites.rs`).
    #[serde(default)]
    pub sites: Vec<Rule>,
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
    /// A test chooses in place of a person. Only the copy that `@okeru/webview/test` makes for itself says so.
    #[serde(default)]
    pub test: bool,
    /// What the menu of its icon has, from `shortcuts` of the manifest.
    #[serde(default)]
    pub shortcuts: Vec<Shortcut>,
    /// What the app has in the menu of a file.
    #[serde(default, rename = "fileMenu")]
    pub file_menu: Vec<FileMenu>,
    /// Whether what goes wrong is written down (`log.rs`).
    #[serde(default, rename = "errorLog")]
    pub error_log: bool,
    /// How the program of whoever makes the app speaks, which lies beside this one (`helper.rs`). Nothing where there is none.
    #[serde(default)]
    pub helper: Option<Speaks>,
}

type Names = BTreeMap<Language, AppName>;

#[derive(Clone, Deserialize)]
pub struct Shortcut {
    #[cfg_attr(
        target_os = "linux",
        expect(dead_code, reason = "the menu there is in a file of the installer")
    )]
    pub name: AppName,
    #[cfg_attr(
        target_os = "linux",
        expect(dead_code, reason = "the menu there is in a file of the installer")
    )]
    #[serde(default)]
    names: Names,
    /// It begins with a slash.
    pub url: PageAddress,
}

/// The rest of it is for the installer and for `Info.plist`.
#[derive(Deserialize)]
pub struct FileMenu {
    pub url: PageAddress,
}

/// What something is called in `language`. `lang`: that of `name`, which is also for whoever speaks none of them.
fn called(name: &AppName, names: &Names, lang: &Language, language: &Language) -> AppName {
    let own = [(lang.as_ref(), name)];
    let others = names.iter().map(|(tag, name)| (tag.as_ref(), name));
    let all: Vec<_> = own.into_iter().chain(others).collect();
    best_of(&all, language.as_ref()).unwrap_or(name).clone()
}

impl About {
    /// That of the app in this folder, as people who use this computer read it.
    pub fn read(folder: &Path) -> Result<(Self, Texts), Box<dyn Error>> {
        let mut about: Self = serde_json::from_slice(&fs::read(folder.join("okeru.json"))?)?;
        let language = system::language();
        about.speak(&language);
        let texts = Texts::new(mem::take(&mut about.texts), language);
        Ok((about, texts))
    }

    /// The app is called as people with this language call it.
    fn speak(&mut self, language: &Language) {
        self.name = called(&self.name, &self.names, &self.lang, language);
    }

    /// What the menu of its icon has, in this language.
    #[cfg(not(target_os = "linux"))]
    pub fn entries(&self, language: &Language) -> Vec<Shortcut> {
        let entries = self.shortcuts.iter().map(|one| Shortcut {
            name: called(&one.name, &one.names, &self.lang, language),
            ..one.clone()
        });
        entries.collect()
    }

    /// Whether the app may be opened there. Any program can open the app with an address, and only these are made for that.
    pub fn has_page(&self, address: &str) -> bool {
        self.shortcuts
            .iter()
            .any(|shortcut| shortcut.url.as_ref() == address)
    }

    pub fn background(&self, is_dark: bool) -> Option<[u8; 3]> {
        self.background_dark.filter(|_| is_dark).or(self.background)
    }
}
