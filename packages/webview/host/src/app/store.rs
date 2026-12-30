//! What differs in an app that came from the Microsoft Store (`src/installer/store.ts`). Windows has installed it as a package: its folder
//! has another name in each version, only Windows itself can begin what is in it, and what it writes into the registry nobody else sees. So
//! what other apps write there is said in the package, and Windows is asked for the rest.
use std::io;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use windows::ApplicationModel::Activation::ActivationKind;
use windows::ApplicationModel::{AppInstance, StartupTask, StartupTaskState};
use windows::UI::StartScreen::{JumpList, JumpListItem, JumpListSystemGroupKind};
use windows::core::{HSTRING, Result, h};
use windows_sys::Win32::Storage::Packaging::Appx::GetCurrentPackageFamilyName;

use crate::app::about::Shortcut;
use crate::app::launch::OPEN;

/// There while the app is to open without its window. What Windows opens at the login has no words of its own.
const HIDDEN: &str = "login-hidden";

/// Such as `12345Example.Notes_8wekyb3d8bbwe`. Nothing for an app that is no package.
fn family() -> Option<&'static str> {
    static FAMILY: OnceLock<Option<String>> = OnceLock::new();
    let family = FAMILY.get_or_init(|| {
        // The longest one has 64 letters
        let mut room = [0_u16; 128];
        let mut length = 128;
        // SAFETY: it writes no more than there is room for, and says how much it was.
        let done = unsafe { GetCurrentPackageFamilyName(&raw mut length, room.as_mut_ptr()) };
        let end = room.iter().position(|letter| *letter == 0)?;
        let name = room.get(..end)?;
        (done == 0).then(|| String::from_utf16_lossy(name))
    });
    family.as_deref()
}
pub fn is_from() -> bool {
    family().is_some()
}
/// Where the app stores things. Anywhere else in `AppData` Windows would give it a place that other programs do not find.
pub fn folder(local: &Path) -> Option<PathBuf> {
    family().map(|family| local.join("Packages").join(family).join("LocalState"))
}

/// On a thread of its own: that of the windows must not wait for Windows.
fn apart<T: Send>(task: impl FnOnce() -> Result<T> + Send) -> io::Result<T> {
    let done = std::thread::scope(|scope| scope.spawn(task).join());
    let done = done.map_err(|_| io::Error::other("Windows gave no answer"))?;
    done.map_err(io::Error::other)
}

/// The package has it when the app says that it uses `login`.
fn login() -> Result<StartupTask> {
    StartupTask::GetAsync(h!("login"))?.join()
}
const fn is_on(state: StartupTaskState) -> bool {
    matches!(
        state,
        StartupTaskState::Enabled | StartupTaskState::EnabledByPolicy
    )
}
pub fn opens_at_login() -> bool {
    apart(|| login()?.State()).is_ok_and(is_on)
}
/// `kept`: where the app stores things.
pub fn set_opens_at_login(wanted: bool, hidden: bool, kept: &Path) -> io::Result<()> {
    let mark = kept.join(HIDDEN);
    if wanted && hidden {
        std::fs::create_dir_all(kept)?;
        std::fs::write(mark, "")?;
    } else if mark.exists() {
        std::fs::remove_file(mark)?;
    }
    let state = apart(move || {
        let task = login()?;
        if wanted {
            return task.RequestEnableAsync()?.join();
        }
        task.Disable()?;
        task.State()
    })?;
    if is_on(state) == wanted {
        return Ok(());
    }
    Err(io::Error::new(
        io::ErrorKind::PermissionDenied,
        "it was changed in the settings of Windows, and only the person can change it back there",
    ))
}
/// Whether Windows has opened the app at the login, and its window is not to be shown.
pub fn is_hidden(kept: &Path) -> bool {
    is_from() && kept.join(HIDDEN).exists() && {
        let kind = apart(|| AppInstance::GetActivatedEventArgs()?.Kind());
        kind.is_ok_and(|kind| kind == ActivationKind::StartupTask)
    }
}

/// Where a terminal finds the command, for as long as the person leaves it on in the settings. It leads to the app in a way that only
/// Windows can go, so it is not looked at any closer.
pub fn has_command(name: &str) -> bool {
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    let place = local.map(|local| local.join(format!(r"Microsoft\WindowsApps\{name}.exe")));
    place.is_some_and(|place| std::fs::symlink_metadata(place).is_ok())
}
pub fn set_command() -> io::Error {
    io::Error::new(
        io::ErrorKind::PermissionDenied,
        "only the person can change it, in the settings of Windows for app execution aliases",
    )
}

/// The menu of the icon (`jump_list.rs`). A link to the program, as others have it there, would not open. `recent`: the words that open
/// each, and its name. They stand under `heading`. Gives the words of those that the person has taken out, which are not put in again.
pub fn write_list(
    shortcuts: &[Shortcut],
    recent: &[(String, String)],
    heading: &str,
) -> Result<Vec<String>> {
    let list = JumpList::LoadCurrentAsync()?.join()?;
    list.SetSystemGroupKind(JumpListSystemGroupKind::None)?;
    let items = list.Items()?;
    let removed = (&items)
        .into_iter()
        .filter(|item| item.RemovedByUser().unwrap_or_default())
        .filter_map(|item| item.Arguments().ok())
        .map(|words| words.to_string_lossy())
        .collect::<Vec<_>>();
    items.Clear()?;
    let add = |words: &str, name: &str, group: &str| {
        let item = JumpListItem::CreateWithArguments(&HSTRING::from(words), &HSTRING::from(name))?;
        item.SetGroupName(&HSTRING::from(group))?;
        items.Append(&item)
    };
    for (words, name) in recent {
        if !removed.contains(words) {
            add(words, name, heading)?;
        }
    }
    for shortcut in shortcuts {
        // Without a group, they are among what the app can do
        add(
            &format!("{OPEN}{}", shortcut.url.as_ref()),
            shortcut.name.as_ref(),
            "",
        )?;
    }
    list.SaveAsync()?.join()?;
    Ok(removed)
}
