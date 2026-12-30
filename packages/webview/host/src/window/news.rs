//! What has to be done on the first thread, where the windows are. Whoever is on another thread sends it.
use std::path::PathBuf;

use tao::window::WindowId;
use wry::RequestAsyncResponder;

use super::Between;
use super::bounds::{Change, Wanted};
#[cfg(unix)]
#[cfg(target_os = "linux")]
use super::find::Find;
use super::title_bar::{Bar, Hold};
use crate::app::launch::Launch;
use crate::host::asked::{Choice, Saying, SignIn};
use crate::menus::badge::Mark;
use crate::menus::{Chosen, Item, Popup, Shortcut, Tray, WhenClosed};
use crate::names::{Keys, Language, NoticeId, Pasted, Place};
use crate::notices::Notice;
#[cfg(target_os = "macos")]
use crate::notices::notified::Name;
use crate::person::guide::Look;
use crate::person::identity::Verify;

/// What has to be done on the first thread, where the windows are.
pub enum News {
    Title(WindowId, String),
    /// The page goes on in another language, or without one.
    Language(Language),
    Choose(WindowId, Choice, RequestAsyncResponder),
    /// The person has chosen these, and they are there.
    Used(Vec<PathBuf>),
    /// The page has said whether it would lose something.
    Closing(WindowId, bool),
    Close(WindowId),
    /// Its page has had time enough to answer.
    Silent(WindowId),
    /// The person wants to go on with it.
    Stay(WindowId),
    AskToClose(WindowId),
    /// `alert` or `confirm`.
    Say(WindowId, Saying, RequestAsyncResponder),
    Print(WindowId),
    /// The person looks for words in the page.
    #[cfg(target_os = "linux")]
    Find(WindowId, Find),
    /// The person clicked on this notification.
    #[cfg(target_os = "macos")]
    Notified(Name),
    /// `notify()` of the page.
    Notice(Box<Notice>, RequestAsyncResponder),
    Unnotice(NoticeId),
    /// The person pressed one of those, and this page is to open. Without one, only the app comes to the front.
    #[cfg_attr(windows, expect(dead_code, reason = "the program is opened once more"))]
    Pressed(Option<Place>),
    /// What is in the clipboard.
    #[cfg(unix)]
    Copied(RequestAsyncResponder),
    #[cfg(unix)]
    Copy(String),
    /// The page of this window opens another one for a page of the app.
    Open(WindowId, String, Wanted),
    /// The person signs in, in the browser. What the page hears then comes with a link.
    SignIn(WindowId, SignIn),
    /// The same for a site of `sites`.
    Site(WindowId, String, Wanted),
    /// Where the window of such a site is by now.
    SiteAt(WindowId, String),
    /// The app was opened again, or on a Mac chosen in the menu of a file.
    Launch(Launch),
    /// From the menu or the Dock of a Mac.
    #[cfg(target_os = "macos")]
    Quit,
    /// The web view that was closed first may go now.
    #[cfg(target_os = "macos")]
    LetGo,
    SetMenu(WindowId, Vec<Item>, RequestAsyncResponder),
    ShowPopup(WindowId, Popup, RequestAsyncResponder),
    SetTray(WindowId, Option<Tray>, RequestAsyncResponder),
    /// Whether the desktop has taken it: the one that was made as this one.
    #[cfg(target_os = "linux")]
    LookAtTray(u32),
    SetShortcuts(WindowId, Vec<Shortcut>, RequestAsyncResponder),
    /// The system asks the person who they are.
    Verify(WindowId, Verify, RequestAsyncResponder),
    LookAtKey(WindowId, Keys, RequestAsyncResponder),
    WhenClosed(WhenClosed),
    /// In a menu, by the picture beside the clock or by a key.
    Chosen(Chosen),
    /// Into the app that was in front before.
    Paste(WindowId, Option<Pasted>, RequestAsyncResponder),
    /// Whether the other app is in front by now.
    Pasting,
    /// Something for the page to hear.
    Run(WindowId, String),
    /// Whether the app may do that.
    MayPaste(RequestAsyncResponder),
    /// The same, and the person is asked.
    AskToPaste(Option<Look>, RequestAsyncResponder),
    /// The settings may have moved, or the person has allowed it.
    #[cfg(target_os = "macos")]
    Guide,
    /// A page wants to know of `Slept`.
    WatchSleep(RequestAsyncResponder),
    /// The computer goes to sleep, or has woken up.
    Slept(bool),
    Screens(WindowId, RequestAsyncResponder),
    Show(WindowId),
    Hide(WindowId),
    Bounds(WindowId, RequestAsyncResponder),
    Change(WindowId, Change),
    Mark(WindowId, Mark),
    /// What the page has to do with the other windows of the app.
    Between(WindowId, Between),
    /// The page wants the app to go on as the newer version.
    Update,
    Bar(WindowId, Bar, RequestAsyncResponder),
    Hold(WindowId, Hold),
    Zoom(WindowId),
    /// The mouse is on the button that the page has painted, or has left it.
    #[cfg(windows)]
    Over(WindowId, bool),
    /// The process of the page has ended, or all of the web view.
    Crashed(WindowId, bool),
    /// After too many crashes, the person wants the page once more.
    OpenAgain(WindowId),
    #[cfg(target_os = "macos")]
    Beat,
    /// The page seems to hang.
    #[cfg(not(target_os = "macos"))]
    Suspect(WindowId),
    /// It has answered.
    Alive(WindowId),
    /// Whether it has. The number says which turn of looking it is.
    Look(WindowId, u32),
    /// The person was asked about a page that hangs, and wants it to be loaded anew or waits.
    Unfreeze(WindowId, bool),
}
