//! What the system shows for a page: windows to choose a file and to ask, and the browser.
use std::error::Error;
use std::path::PathBuf;
use std::pin::Pin;
use std::process::{Command, Stdio};
#[cfg(target_os = "linux")]
use std::sync::Arc;

use rfd::{AsyncFileDialog, AsyncMessageDialog, FileHandle, MessageButtons, MessageDialogResult};
use tao::window::Window;

#[cfg(target_os = "linux")]
use crate::host::Host;
use crate::host::asked::Choice;
use crate::names::{AppId, AppName, Ending, Said};

pub type Later<T> = Pin<Box<dyn Future<Output = T> + Send>>;

/// Begins on the first thread, as a Mac wants it. The answer may be waited for on another.
/// `is_test`: a test may have chosen already, and nobody is there to press a button.
pub fn choose(window: &Window, choice: &Choice, is_test: bool) -> Later<Vec<PathBuf>> {
    if let Some(paths) = choice.chosen.as_ref().filter(|_| is_test) {
        return Box::pin(std::future::ready(paths.clone()));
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
        if let Some(home) = std::env::var_os("HOME").filter(|_| cfg!(target_os = "linux")) {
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
    without_key(&gtk::glib::dgettext(Some("gtk30"), word))
}
/// The label of a button without the letter that presses it: `_Save`, and `保存(_S)` where the letter is not in the word.
#[cfg(target_os = "linux")]
fn without_key(label: &str) -> String {
    let word = label.split_once("(_").map_or(label, |(word, _)| word);
    word.trim().replace('_', "")
}

/// Waits on a thread of its own: the windows go on.
pub fn wait<T: 'static>(later: Later<T>, then: impl FnOnce(T) + Send + 'static) {
    std::thread::spawn(move || then(pollster::block_on(later)));
}
pub fn language() -> String {
    sys_locale::get_locale().unwrap_or_default()
}

/// Whether the page will see `prefers-color-scheme: dark`. It is asked before there is a window, so that none is shown in the wrong colour.
#[cfg(target_os = "linux")]
pub fn is_dark() -> bool {
    use gtk::prelude::GtkSettingsExt;
    let is_named_so = |name: &str| name.to_lowercase().ends_with("dark");
    std::env::var("GTK_THEME").map_or_else(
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
    let from = |name: &str| std::env::var_os(name).map(PathBuf::from);
    let folder = if cfg!(windows) {
        let local = from("LOCALAPPDATA");
        #[cfg(windows)]
        let local = local.map(|local| crate::app::store::folder(&local).unwrap_or(local));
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

/// Asks before what is not saved is lost, in the words of `language`.
pub fn may_leave(window: &Window, name: &AppName, language: &str) -> Later<bool> {
    let (text, leave, stay) = match language.get(..2) {
        Some("ja") => ("保存していない変更は失われます。", "閉じる", "キャンセル"),
        Some("zh") => ("未保存的更改将会丢失。", "关闭", "取消"),
        _ => (
            "Changes that are not saved will be lost.",
            "Close",
            "Cancel",
        ),
    };
    let buttons = MessageButtons::OkCancelCustom(leave.into(), stay.into());
    let said = shown(window, name, text, buttons);
    Box::pin(async move {
        match said.await {
            MessageDialogResult::Ok | MessageDialogResult::Yes => true,
            MessageDialogResult::Custom(said) => said == leave,
            MessageDialogResult::Cancel | MessageDialogResult::No => false,
        }
    })
}
/// Whether the web view does not begin because an app with the same folder has it open with other `ARGUMENTS` (`ERROR_INVALID_STATE`).
#[cfg(windows)]
pub fn has_older_open(error: &wry::Error) -> bool {
    use webview2_com::Error::WindowsError;
    matches!(error, wry::Error::WebView2Error(WindowsError(error)) if error.code().0.cast_unsigned() == 0x8007_139F)
}
/// The person would see nothing at all. Returns once they have read it.
#[cfg(windows)]
pub fn tell_of_older(window: &Window, name: &AppName, language: &str) {
    let text = match language.get(..2) {
        Some("ja") => {
            "このアプリの別のバージョンが開いています。閉じてから、もう一度開いてください。"
        }
        Some("zh") => "此应用的另一个版本正在运行。请先关闭，然后重新打开。",
        _ => "Another version of this app is open. Close it, and open this one again.",
    };
    rfd::MessageDialog::new()
        .set_parent(window)
        .set_title(name.as_ref())
        .set_description(text)
        .show();
}
fn shown(
    window: &Window,
    name: &AppName,
    text: &str,
    buttons: MessageButtons,
) -> Later<MessageDialogResult> {
    let dialog = AsyncMessageDialog::new()
        .set_parent(window)
        .set_title(name.as_ref())
        .set_description(text)
        .set_buttons(buttons);
    Box::pin(dialog.show())
}
/// Whether the person has chosen the first of two buttons, which Enter presses. Nothing when it was neither, such as with Escape. On
/// Windows they are always Yes and No.
#[cfg(not(target_os = "linux"))]
pub fn ask(
    window: &Window,
    name: &AppName,
    text: &str,
    [first, second]: [&'static str; 2],
) -> Later<Option<bool>> {
    let buttons = if cfg!(windows) {
        MessageButtons::YesNo
    } else {
        MessageButtons::OkCancelCustom(first.into(), second.into())
    };
    let said = shown(window, name, text, buttons);
    Box::pin(async move {
        match said.await {
            MessageDialogResult::Yes => Some(true),
            MessageDialogResult::No => Some(false),
            MessageDialogResult::Custom(said) => Some(said == first),
            MessageDialogResult::Cancel | MessageDialogResult::Ok => None,
        }
    })
}
/// The dialogs of `rfd` would not tell the second button from Escape here.
#[cfg(target_os = "linux")]
pub fn ask(
    window: &Window,
    name: &AppName,
    text: &str,
    [first, second]: [&'static str; 2],
) -> Later<Option<bool>> {
    use gtk::prelude::*;
    use tao::platform::unix::WindowExtUnix;
    let dialog = gtk::MessageDialog::new(
        Some(window.gtk_window()),
        gtk::DialogFlags::MODAL | gtk::DialogFlags::DESTROY_WITH_PARENT,
        gtk::MessageType::Other,
        gtk::ButtonsType::None,
        text,
    );
    dialog.set_title(name.as_ref());
    dialog.set_position(gtk::WindowPosition::CenterOnParent);
    dialog.add_button(first, gtk::ResponseType::Yes);
    dialog.add_button(second, gtk::ResponseType::No);
    dialog.set_default_response(gtk::ResponseType::Yes);
    let (give, take) = std::sync::mpsc::channel();
    dialog.connect_response(move |dialog, said| {
        let is_first = said == gtk::ResponseType::Yes;
        let is_one = is_first || said == gtk::ResponseType::No;
        let _ = give.send(is_one.then_some(is_first));
        // SAFETY: nothing else has this window
        unsafe { dialog.destroy() };
    });
    dialog.present();
    // It is waited for on a thread of its own. When the window goes, so does the question
    Box::pin(async move { take.recv().ok().flatten() })
}

/// `alert`, or `confirm` when it `asks`. The answer is whether the person agreed.
pub fn say(window: &Window, name: &AppName, text: &Said, asks: bool) -> Later<bool> {
    let buttons = if asks {
        MessageButtons::OkCancel
    } else {
        MessageButtons::Ok
    };
    let shown = AsyncMessageDialog::new()
        .set_parent(window)
        .set_title(name.as_ref())
        .set_description(text.as_ref())
        .set_buttons(buttons)
        .show();
    Box::pin(async move { shown.await == MessageDialogResult::Ok })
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
        std::thread::spawn(move || child.wait());
    }
}

/// What is different in the web view of Linux.
#[cfg(target_os = "linux")]
pub fn as_elsewhere(
    view: &wry::WebView,
    window: &Window,
    name: &AppName,
    allowed: &crate::app::allowed::Allowed,
    host: &Arc<Host>,
) {
    use wry::WebViewExtUnix;
    crate::exchange::drag::tell(view);
    allowed.tell(view);
    say_as_app(&view.webview(), window, name, host);
}

/// `alert` and `confirm` in the words of GTK. The web view would give the address of the page as a title, and often English buttons: its
/// own words are a package that Ubuntu does not have for this version.
#[cfg(target_os = "linux")]
fn say_as_app(view: &webkit2gtk::WebView, window: &Window, name: &AppName, host: &Arc<Host>) {
    use gtk::prelude::*;
    use tao::platform::unix::WindowExtUnix;
    use webkit2gtk::{ScriptDialogType, WebViewExt};
    let above = window.gtk_window().downgrade();
    let name = name.clone();
    let host = host.clone();
    view.connect_script_dialog(move |_, dialog| {
        let kind = dialog.dialog_type();
        let buttons = match kind {
            ScriptDialogType::Alert => gtk::ButtonsType::Ok,
            ScriptDialogType::Confirm | ScriptDialogType::Prompt => gtk::ButtonsType::OkCancel,
            ScriptDialogType::BeforeUnloadConfirm | _ => return false,
        };
        let text = dialog.message().unwrap_or_default();
        // One of a frame would look as if the app said it. It is as if the person had closed it at once
        let Some(text) = text.strip_prefix(host.pass.word()) else {
            return true;
        };
        let shown = gtk::MessageDialog::new(
            above.upgrade().as_ref(),
            gtk::DialogFlags::MODAL | gtk::DialogFlags::DESTROY_WITH_PARENT,
            gtk::MessageType::Other,
            buttons,
            text,
        );
        shown.set_title(name.as_ref());
        shown.set_position(gtk::WindowPosition::CenterOnParent);
        shown.set_default_response(gtk::ResponseType::Ok);
        let entry = (kind == ScriptDialogType::Prompt).then(|| {
            let entry = gtk::Entry::new();
            entry.set_text(&dialog.prompt_get_default_text().unwrap_or_default());
            entry.set_activates_default(true);
            shown.content_area().add(&entry);
            entry.show();
            entry
        });
        host.stands.begin();
        let host = host.clone();
        let dialog = dialog.clone();
        shown.connect_response(move |shown, said| {
            let agrees = said == gtk::ResponseType::Ok;
            if kind == ScriptDialogType::Confirm {
                dialog.confirm_set_confirmed(agrees);
            } else if let Some(entry) = entry.as_ref().filter(|_| agrees) {
                dialog.prompt_set_text(&entry.text());
            }
            // The page goes on
            host.stands.end();
            dialog.close();
            // SAFETY: nothing else has this window
            unsafe { shown.destroy() };
        });
        shown.present();
        true
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "linux")]
    #[test]
    fn a_title_has_no_letter_to_press() {
        for (label, word) in [
            ("_Save", "Save"),
            ("Ö_ffnen", "Öffnen"),
            ("保存(_S)", "保存"),
            ("저장 (_S)", "저장"),
        ] {
            assert_eq!(without_key(label), word);
        }
    }

    #[test]
    fn only_addresses_of_a_browser_are_opened() {
        assert!(is_for_browser("https://example.com") && is_for_browser("MAILTO:a@example.com"));
        for other in [
            "file:///etc/passwd",
            "calc.exe",
            "javascript:1",
            "あああああ",
        ] {
            assert!(!is_for_browser(other), "{other}");
        }
    }
}
