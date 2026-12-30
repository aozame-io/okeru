//! In English, which is also for whoever speaks none of the others.
use super::Text;

pub(super) const fn text(text: Text) -> &'static str {
    match text {
        Text::AddApp => {
            "1. Click + and add “{app}”\n2. Choose which apps you allow it for\n3. Read what you are asked, go on, and enter the password of your Mac"
        }
        Text::AlreadyOpen => {
            "Another version of this app is open. Close it, and open this one again."
        }
        Text::Cancel => "Cancel",
        Text::Changed => {
            "“{file}” was changed somewhere else after it was opened. If you replace it, those changes are lost. Replace it?"
        }
        Text::Close => "Close",
        Text::CloseWindow => "Close Window",
        Text::Copy => "Copy",
        Text::Crashed => "The app has stopped several times, so it was not reloaded.",
        Text::Cut => "Cut",
        Text::Edit => "Edit",
        Text::Find => "Find…",
        Text::FindNext => "Find Next",
        Text::FindPrevious => "Find Previous",
        Text::Frozen => {
            "The app is not responding. If you reload it, changes that are not saved will be lost."
        }
        Text::Fullscreen => "Full Screen",
        Text::Hide => "Hide {app}",
        Text::Minimize => "Minimize",
        Text::OpenAgain => "Open Again",
        Text::Paste => "Paste",
        Text::Quit => "Quit",
        Text::Recent => "Recent",
        Text::Redo => "Redo",
        Text::Reload => "Reload",
        Text::SelectAll => "Select All",
        Text::TurnOn => {
            "1. Find “{app}” in the list, or add it with + when it is not there\n2. Turn on the switch beside it\n3. If you are asked, enter the password of your Mac"
        }
        Text::Undo => "Undo",
        Text::Unsaved => "Changes that are not saved will be lost.",
        Text::Wait => "Wait",
        Text::Window => "Window",
        Text::Working => "The app is working",
    }
}
