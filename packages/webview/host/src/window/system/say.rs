//! What the person is asked, in a window of the system.
#[cfg(target_os = "linux")]
use std::sync::{Arc, mpsc};

use rfd::{AsyncMessageDialog, MessageButtons, MessageDialogResult};
use tao::window::Window;

use super::Later;
#[cfg(windows)]
use super::ask;
#[cfg(target_os = "linux")]
use crate::app::allowed::Allowed;
use crate::app::texts::{Text, Texts};
#[cfg(target_os = "linux")]
use crate::exchange::drag::tell;
#[cfg(target_os = "linux")]
use crate::host::Host;
use crate::names::{AppName, Said};

/// Asks before what is not saved is lost.
pub fn may_leave(window: &Window, name: &AppName, texts: &Texts) -> Later<bool> {
    let buttons = [Text::Close, Text::Cancel].map(|text| texts.say(text));
    let said = ask(window, name, &texts.say(Text::Unsaved), buttons);
    Box::pin(async move { said.await == Some(true) })
}

/// Whether the web view does not begin because an app with the same folder has it open with other `ARGUMENTS` (`ERROR_INVALID_STATE`).
#[cfg(windows)]
pub fn has_older_open(error: &wry::Error) -> bool {
    use webview2_com::Error::WindowsError;
    matches!(error, wry::Error::WebView2Error(WindowsError(error)) if error.code().0.cast_unsigned() == 0x8007_139F)
}

/// The person would see nothing at all. Returns once they have read it.
#[cfg(windows)]
pub fn tell_of_older(window: &Window, name: &AppName, texts: &Texts) {
    rfd::MessageDialog::new()
        .set_parent(window)
        .set_title(name.as_ref())
        .set_description(texts.say(Text::AlreadyOpen))
        .show();
}

/// Whether the person has chosen the first of two buttons, which Enter presses. Nothing when it was neither, such as with Escape.
#[cfg(target_os = "macos")]
pub fn ask(
    window: &Window,
    name: &AppName,
    text: &str,
    [first, second]: [String; 2],
) -> Later<Option<bool>> {
    let dialog = AsyncMessageDialog::new()
        .set_parent(window)
        .set_title(name.as_ref())
        .set_description(text)
        .set_buttons(MessageButtons::OkCancelCustom(first.clone(), second));
    let said = dialog.show();
    Box::pin(async move {
        match said.await {
            MessageDialogResult::Custom(said) => Some(said == first),
            MessageDialogResult::Yes
            | MessageDialogResult::No
            | MessageDialogResult::Cancel
            | MessageDialogResult::Ok => None,
        }
    })
}

/// The dialogs of `rfd` would not tell the second button from Escape here.
#[cfg(target_os = "linux")]
pub fn ask(
    window: &Window,
    name: &AppName,
    text: &str,
    [first, second]: [String; 2],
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
    dialog.add_button(&first, gtk::ResponseType::Yes);
    dialog.add_button(&second, gtk::ResponseType::No);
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
