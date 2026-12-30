//! What the maker of the app has to allow for each question.
use super::asked::Asked;
use crate::app::allowed::What;
use crate::menus::WhenClosed;
use crate::window::bounds::Change;

/// What the maker of the app has to have said for this. The rest is of every app, and stands here by name: a new question does not
/// compile until somebody has decided what it needs.
pub(super) fn needed(asked: &Asked) -> Option<What> {
    Some(match asked {
        Asked::Disk(_) | Asked::DiskWrite(_) | Asked::DiskDraft(_) => What::Files,
        Asked::Tray(_) | Asked::WhenClosed(WhenClosed::Tray) => What::Tray,
        Asked::Notice(_) | Asked::NoticePicture | Asked::Unnotice(_) => What::Notifications,
        Asked::Shortcuts(_) | Asked::Shortcut(_) => What::Shortcuts,
        Asked::Login(_) => What::Login,
        Asked::Identity(_) => What::Identity,
        Asked::Change(Change::Top(_)) => What::Top,
        Asked::Mark(_) => What::Badge,
        Asked::Secret(_) | Asked::SetSecret(_) => What::Secrets,
        Asked::Awake(_) => What::Awake,
        Asked::Idle => What::Idle,
        Asked::Power | Asked::WatchSleep => What::Power,
        Asked::Paste(_) | Asked::MayPaste | Asked::AskToPaste(_) => What::Paste,
        Asked::Settings(what) => *what,
        Asked::Device => What::Device,
        Asked::Load(_) => What::Load,
        Asked::Apps => What::Apps,
        Asked::Find(_) => What::Network,
        Asked::Usb => What::Usb,
        Asked::Bluetooth => What::Bluetooth,
        // `answer` tells the page that these are denied, as the web does
        #[cfg(target_os = "macos")]
        Asked::MayNotify | Asked::AskToNotify | Asked::Notify(_) | Asked::Unnotify(_) => {
            return None;
        }
        #[cfg(unix)]
        Asked::Copied | Asked::Copy(_) => What::Clipboard,
        Asked::Launched(_)
        | Asked::Reloaded
        | Asked::Blocked(_)
        | Asked::Read(..)
        | Asked::Write(_)
        | Asked::Overwrite(_)
        | Asked::Changed(_)
        | Asked::Language(_)
        | Asked::Choose(_)
        | Asked::List(_)
        | Asked::Within(..)
        | Asked::Remove(..)
        | Asked::Way(..)
        | Asked::Closing(_)
        | Asked::Say(_)
        | Asked::Print
        | Asked::Menu(_)
        | Asked::Popup(_)
        | Asked::WhenClosed(WhenClosed::Quit | WhenClosed::Dock)
        // `may` looks at the commands
        | Asked::Program(_)
        | Asked::Fetch(_)
        | Asked::Link(_)
        | Asked::Screens
        | Asked::System
        | Asked::Command(_)
        | Asked::Help(_)
        | Asked::Error(_)
        | Asked::ShowErrors
        | Asked::Show
        | Asked::Hide
        | Asked::Bounds
        | Asked::Change(_)
        | Asked::Open(..)
        | Asked::Visit(_)
        | Asked::SignIn(_)
        | Asked::Bar(_)
        | Asked::Hold(_)
        | Asked::Zoom
        | Asked::Windows
        | Asked::HearWindows
        | Asked::Send(..)
        | Asked::Take
        | Asked::Took(..)
        | Asked::Dropped
        | Asked::Close
        | Asked::Newer
        | Asked::Update => return None,
    })
}
