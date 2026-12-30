//! What the person is asked, in a window of the system.
#[cfg(target_os = "linux")]
use std::sync::{Arc, mpsc};

use rfd::{AsyncMessageDialog, MessageButtons, MessageDialogResult};
use tao::window::Window;

use super::Later;
#[cfg(target_os = "linux")]
use crate::app::allowed::Allowed;
#[cfg(target_os = "linux")]
use crate::exchange::drag::tell;
#[cfg(target_os = "linux")]
use crate::host::Host;
use crate::names::{AppName, Said};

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
    use tao::platform::unix::WindowExtUnix as _;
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
    let (give, take) = mpsc::channel();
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

/// What is different in the web view of Linux.
#[cfg(target_os = "linux")]
pub fn as_elsewhere(
    view: &wry::WebView,
    window: &Window,
    name: &AppName,
    allowed: &Allowed,
    host: &Arc<Host>,
) {
    use wry::WebViewExtUnix as _;
    tell(view);
    allowed.tell(view);
    say_as_app(&view.webview(), window, name, host);
}

/// `alert` and `confirm` in the words of GTK. The web view would give the address of the page as a title, and often English buttons: its
/// own words are a package that Ubuntu does not have for this version.
#[cfg(target_os = "linux")]
fn say_as_app(view: &webkit2gtk::WebView, window: &Window, name: &AppName, host: &Arc<Host>) {
    use gtk::prelude::*;
    use tao::platform::unix::WindowExtUnix as _;
    use webkit2gtk::{ScriptDialogType, WebViewExt as _};
    let above = window.gtk_window().downgrade();
    let name = name.clone();
    let host = Arc::clone(host);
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
        let host = Arc::clone(&host);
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
