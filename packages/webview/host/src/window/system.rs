//! What the system shows for a page: windows to choose a file and to ask, and the browser.
#[cfg(target_os = "macos")]
mod alert;
#[cfg(windows)]
mod dialog;
mod say;

use std::error::Error;
use std::path::PathBuf;
use std::pin::Pin;
use std::process::{Command, Stdio};
use std::{env, future, thread};

#[cfg(target_os = "macos")]
pub use alert::ask;
#[cfg(windows)]
pub use dialog::ask;
#[cfg(target_os = "linux")]
use gtk::glib;
use rfd::{AsyncFileDialog, FileHandle};
#[cfg(target_os = "linux")]
pub use say::as_elsewhere;
#[cfg(target_os = "linux")]
pub use say::ask;
#[cfg(windows)]
pub use say::{has_older_open, tell_of_older};
pub use say::{may_leave, say};
use tao::window::Window;

#[cfg(windows)]
use crate::app::store;
use crate::host::asked::Choice;
use crate::names::{AppId, Ending, Language};

pub type Later<T> = Pin<Box<dyn Future<Output = T> + Send>>;

/// Begins on the first thread, as a Mac wants it. The answer may be waited for on another.
/// `is_test`: a test may have chosen already, and nobody is there to press a button.
pub fn choose(window: &Window, choice: &Choice, is_test: bool) -> Later<Vec<PathBuf>> {
    if let Some(paths) = choice.chosen.as_ref().filter(|_| is_test) {
        return Box::pin(future::ready(paths.clone()));
    }
    let mut dialog = AsyncFileDialog::new().set_parent(window);
    for kind in &choice.kinds {
        let endings: Vec<_> = kind.endings.iter().map(Ending::as_ref).collect();
        dialog = dialog.add_filter(kind.name.as_ref(), &endings);
    }
    if !choice.name.as_ref().is_empty() {
        dialog = dialog.set_file_name(choice.name.as_ref());
    }
    // Without a title there would be an English one. Windows and a Mac have their own
    #[cfg(target_os = "linux")]
    {
        dialog = dialog.set_title(title(choice));
    }
    let paths = |files: Vec<FileHandle>| files.iter().map(|file| file.path().into()).collect();
    if choice.folder {
        // Linux would begin with the files that were last used, where no folder can be chosen
        if let Some(home) = env::var_os("HOME").filter(|_| cfg!(target_os = "linux")) {
            dialog = dialog.set_directory(home);
        }
        let folder = dialog.pick_folder();
        Box::pin(async move { paths(folder.await.into_iter().collect()) })
    } else if choice.saves {
        let file = dialog.save_file();
        Box::pin(async move { paths(file.await.into_iter().collect()) })
    } else if choice.several {
        let files = dialog.pick_files();
        Box::pin(async move { paths(files.await.unwrap_or_default()) })
    } else {
        let file = dialog.pick_file();
        Box::pin(async move { paths(file.await.into_iter().collect()) })
    }
}

/// The word on the button that agrees, which GTK has in every language.
#[cfg(target_os = "linux")]
fn title(choice: &Choice) -> String {
    let word = if choice.saves { "_Save" } else { "_Open" };
    without_key(&glib::dgettext(Some("gtk30"), word))
}

/// The label of a button without the letter that presses it: `_Save`, and `保存(_S)` where the letter is not in the word.
#[cfg(target_os = "linux")]
fn without_key(label: &str) -> String {
    let word = label.split_once("(_").map_or(label, |(word, _)| word);
    word.trim().replace('_', "")
}

/// Waits on a thread of its own: the windows go on.
pub fn wait<T: 'static>(later: Later<T>, then: impl FnOnce(T) + Send + 'static) {
    thread::spawn(move || then(pollster::block_on(later)));
}

pub fn language() -> Language {
    let language = sys_locale::get_locale().unwrap_or_default();
    language.try_into().unwrap_or_default()
}

/// Whether the page will see `prefers-color-scheme: dark`. It is asked before there is a window, so that none is shown in the wrong colour.
#[cfg(target_os = "linux")]
pub fn is_dark() -> bool {
    use gtk::prelude::GtkSettingsExt as _;
    let is_named_so = |name: &str| name.to_lowercase().ends_with("dark");
    env::var("GTK_THEME").map_or_else(
        |_| {
            gtk::Settings::default().is_some_and(|settings| {
                settings.is_gtk_application_prefer_dark_theme()
                    || settings
                        .gtk_theme_name()
                        .is_some_and(|name| is_named_so(&name))
            })
        },
        |name| is_named_so(&name),
    )
}

#[cfg(target_os = "macos")]
pub fn is_dark() -> bool {
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use objc2_foundation::{NSString, ns_string};
    // SAFETY: both take and give what is written here. The key is there only while the Mac is dark.
    let style: Option<Retained<NSString>> = unsafe {
        let kept: Retained<AnyObject> = msg_send![class!(NSUserDefaults), standardUserDefaults];
        msg_send![&*kept, stringForKey: ns_string!("AppleInterfaceStyle")]
    };
    style.is_some_and(|style| style.to_string() == "Dark")
}

#[cfg(windows)]
pub fn is_dark() -> bool {
    windows_registry::CURRENT_USER
        .open(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .and_then(|look| look.get_u32("AppsUseLightTheme"))
        .is_ok_and(|is_light| is_light == 0)
}

/// The folder for what the page stores, by the id of the app: two apps may have one name.
pub fn kept_in(id: &AppId) -> Result<PathBuf, Box<dyn Error>> {
    let from = |name: &str| env::var_os(name).map(PathBuf::from);
    let folder = if cfg!(windows) {
        let local = from("LOCALAPPDATA");
        #[cfg(windows)]
        let local = local.map(|local| store::folder(&local).unwrap_or(local));
        local
    } else if cfg!(target_os = "macos") {
        from("HOME").map(|home| home.join("Library/Application Support"))
    } else {
        from("XDG_DATA_HOME").or_else(|| from("HOME").map(|home| home.join(".local/share")))
    };
    Ok(folder
        .ok_or("there is no folder for what the app stores")?
        .join(id.as_str()))
}

/// Only what a browser opens: another address could begin a program.
fn is_for_browser(address: &str) -> bool {
    ["http://", "https://", "mailto:"].iter().any(|kind| {
        let start = address.get(..kind.len());
        start.is_some_and(|start| start.eq_ignore_ascii_case(kind))
    })
}

pub fn visit(address: &str) {
    if is_for_browser(address) {
        open(address);
    }
}

/// Only for an address that is known to be harmless.
pub fn open(address: &str) {
    let mut command = if cfg!(target_os = "macos") {
        Command::new("open")
    } else if cfg!(windows) {
        let mut command = Command::new("rundll32");
        command.arg("url.dll,FileProtocolHandler");
        command
    } else {
        Command::new("xdg-open")
    };
    command
        .arg(address)
        .stdin(Stdio::null())
        .stdout(Stdio::null());
    if let Ok(mut child) = command.spawn() {
        thread::spawn(move || child.wait());
    }
}

#[cfg(test)]
mod tests;
