//! What a page asks of its window (`src/page.ts`). There are only these few things, and only those of `disk.rs` take a path.
mod parts;
mod read;

use parts::Sending;
pub use parts::{
    Arrived, Choice, Given, Inside, Launched, Listed, Login, Opening, Range, Saying, SignIn, Visit,
};
pub use read::said;
use read::{in_address, text};

use crate::app::allowed::What;
use crate::computer::awake::Awake;
use crate::computer::network::Search;
use crate::files::{FileNumber, disk};
use crate::host::fetch;
use crate::menus::badge::Mark;
use crate::menus::{Item, Popup, Shortcut, Tray, WhenClosed};
use crate::names::{Failure, Keys, Language, NoticeId, PageError, Pasted, Said, Sent};
use crate::notices::Notice;
#[cfg(target_os = "macos")]
use crate::notices::notified;
use crate::person::guide::Look;
use crate::person::identity::Verify;
use crate::person::secrets::{Named, Secret};
use crate::programs;
use crate::programs::helper::Help;
use crate::programs::link;
use crate::window::bounds::{Change, State};
use crate::window::title_bar::{Bar, Hold};

/// What a page may ask for.
pub enum Asked {
    /// What the window was opened with. `true` from a page that has just been loaded.
    Launched(bool),
    /// Whether the page was loaded anew, as the one before crashed or hung.
    Reloaded,
    /// The page wanted to connect to this one, and its policy has kept it from that.
    Blocked(Said),
    Read(FileNumber, Range),
    /// Not when somebody else has changed it since the page last had it.
    Write(FileNumber),
    Overwrite(FileNumber),
    Choose(Choice),
    /// What is in a folder.
    List(FileNumber),
    Within(FileNumber, Inside),
    Remove(FileNumber, Inside),
    /// The way from a folder to what is in it.
    Way(FileNumber, FileNumber),
    /// Files and folders by where they are.
    Disk(disk::Question),
    DiskWrite(disk::Writing),
    DiskDraft(disk::Step),
    #[cfg(unix)]
    Copied,
    #[cfg(unix)]
    Copy(String),
    /// The page was asked whether it may be closed. `true` when it would lose something.
    Closing(bool),
    /// `alert` and `confirm`, which the web view of a Mac does not show.
    Say(Saying),
    Print,
    /// All menus of the window.
    Menu(Vec<Item>),
    /// One that opens where the person has clicked.
    Popup(Popup),
    /// Nothing takes it away.
    Tray(Option<Tray>),
    Shortcuts(Vec<Shortcut>),
    /// Whether a key could be one of them. It takes nothing.
    Shortcut(Keys),
    /// What the button of the last window does that closes it.
    WhenClosed(WhenClosed),
    /// Whether the app opens when the person logs in, or that it is to.
    Login(Option<Login>),
    /// What the person is asked before a file of this name is written over.
    Changed(Said),
    /// The one that the page goes on in. Empty: that of the system.
    Language(Language),
    /// About programs of the computer.
    Program(Box<programs::Question>),
    /// Something of the web, or a part of it.
    Fetch(fetch::Asked),
    /// To and from the helper (`link.rs`).
    Link(link::Asked),
    /// Into the app that was in front before: this, or what is in the clipboard already.
    Paste(Option<Pasted>),
    MayPaste,
    /// With what stands beside the settings meanwhile, if the app wants that.
    AskToPaste(Option<Look>),
    /// Where the person allows this in the settings of the system.
    Settings(What),
    /// Whether the system can say who the person is, or that it is to ask.
    Identity(Option<Verify>),
    /// Until it is asked for something else. Nothing lets the computer sleep again.
    Awake(Option<Awake>),
    /// For how long nobody has touched the computer.
    Idle,
    /// How the battery is.
    Power,
    /// The page wants to know when the computer sleeps and wakes up.
    WatchSleep,
    Screens,
    /// What is kept in the place that the system has for it.
    Secret(Named),
    SetSecret(Secret),
    /// Which system this is.
    System,
    /// What this computer is called, and its addresses.
    Device,
    /// How much it has to do. `true` when only a window that is seen wants to know.
    Load(#[cfg_attr(unix, expect(dead_code, reason = "the others tell their page"))] bool),
    /// The apps that are open.
    Apps,
    /// Devices on the network.
    Find(Search),
    Usb,
    Bluetooth,
    /// Whether a terminal finds the app, or that it is to.
    Command(Option<bool>),
    /// Something that the helper of the app does.
    Help(Help),
    /// For the file with what went wrong.
    Error(PageError),
    /// Shows the person where that file is.
    ShowErrors,
    Show,
    Hide,
    /// How the window is, and how large.
    Bounds,
    Change(Change),
    Open(Opening, Option<Sent>),
    Visit(Visit),
    /// The browser opens a page to sign in on, and a link of the app comes from there.
    SignIn(SignIn),
    /// The title bar that the page paints. The answer is how far from the left the buttons of a Mac reach.
    Bar(Bar),
    Hold(Hold),
    /// As two clicks on a title bar do.
    Zoom,
    /// On the icon of the app.
    Mark(Mark),
    /// All windows of the app.
    Windows,
    /// The page wants to know when they change.
    HearWindows,
    Send(Sending, Sent),
    /// What has been sent to this window.
    Take,
    /// It is there, or why it is not.
    Took(u64, Option<Failure>),
    /// Where the person has let go of what they dragged.
    Dropped,
    #[cfg(target_os = "macos")]
    MayNotify,
    #[cfg(target_os = "macos")]
    AskToNotify,
    #[cfg(target_os = "macos")]
    Notify(notified::Notice),
    /// The notification is not needed any more.
    #[cfg(target_os = "macos")]
    Unnotify(NoticeId),
    /// `notify()`, which all three systems have.
    Notice(Box<Notice>),
    /// The PNG in the question is for the next one.
    NoticePicture,
    /// The same for `notify()` as `Unnotify`.
    Unnotice(NoticeId),
    Close,
    /// Whether there is a newer version. It is on this computer by the time that the page is told.
    Newer,
    /// The app is to end, and to open again as that version.
    Update,
}

impl Asked {
    /// `name`: what comes after the place for questions in the address. What is wrong is for whoever wrote the page.
    pub fn read(name: &str, body: &[u8]) -> Result<Self, String> {
        // The bytes of the file itself are the body
        match name.split_once('/') {
            Some(("diskwrite", how)) => return in_address(how).map(Self::DiskWrite),
            Some(("diskdraft", step)) => return in_address(step).map(Self::DiskDraft),
            _ => {}
        }
        let (name, number) = name.split_once('/').unwrap_or((name, ""));
        Ok(match name {
            "launched" => Self::Launched(said(body)?),
            "reloaded" => Self::Reloaded,
            "blocked" => Self::Blocked(said(body)?),
            "read" => Self::Read(number.parse()?, said(body)?),
            "write" => Self::Write(number.parse()?),
            "overwrite" => Self::Overwrite(number.parse()?),
            "changed" => Self::Changed(text(body)?.try_into()?),
            "language" => Self::Language(text(body)?.try_into()?),
            "choose" => Self::Choose(said(body)?),
            "list" => Self::List(number.parse()?),
            "within" => Self::Within(number.parse()?, said(body)?),
            "remove" => Self::Remove(number.parse()?, said(body)?),
            "way" => Self::Way(number.parse()?, said(body)?),
            "disk" => Self::Disk(said(body)?),
            #[cfg(unix)]
            "copied" => Self::Copied,
            #[cfg(unix)]
            "copy" => Self::Copy(text(body)?),
            "say" => Self::Say(said(body)?),
            #[cfg(target_os = "macos")]
            "maynotify" => Self::MayNotify,
            #[cfg(target_os = "macos")]
            "asktonotify" => Self::AskToNotify,
            #[cfg(target_os = "macos")]
            "notify" => Self::Notify(said(body)?),
            #[cfg(target_os = "macos")]
            "unnotify" => Self::Unnotify(text(body)?.try_into()?),
            "notice" => Self::Notice(Box::new(said(body)?)),
            "noticepicture" => Self::NoticePicture,
            "unnotice" => Self::Unnotice(text(body)?.try_into()?),
            "menu" => Self::Menu(said(body)?),
            "popup" => Self::Popup(said(body)?),
            "tray" => Self::Tray(said(body)?),
            "shortcuts" => Self::Shortcuts(said(body)?),
            "shortcut" => Self::Shortcut(said(body)?),
            "whenclosed" => Self::WhenClosed(said(body)?),
            "login" => Self::Login(said(body)?),
            "paste" => Self::Paste(said(body)?),
            "maypaste" => Self::MayPaste,
            "asktopaste" => Self::AskToPaste(said(body)?),
            "settings" => Self::Settings(said(body)?),
            "identity" => Self::Identity(said(body)?),
            "awake" => Self::Awake(said(body)?),
            "idle" => Self::Idle,
            "power" => Self::Power,
            "watchsleep" => Self::WatchSleep,
            "screens" => Self::Screens,
            "secret" => Self::Secret(said(body)?),
            "setsecret" => Self::SetSecret(Secret::read(body)?),
            "system" => Self::System,
            "device" => Self::Device,
            "load" => Self::Load(said(body)?),
            "apps" => Self::Apps,
            "find" => Self::Find(said(body)?),
            "usb" => Self::Usb,
            "bluetooth" => Self::Bluetooth,
            "command" => Self::Command(said(body)?),
            "help" => Self::Help(said(body)?),
            "error" => Self::Error(said(body)?),
            "showerrors" => Self::ShowErrors,
            "show" => Self::Show,
            "hide" => Self::Hide,
            "state" => said::<Option<State>>(body)?
                .map_or(Self::Bounds, |state| Self::Change(Change::State(state))),
            "resize" => Self::Change(Change::Size(said(body)?)),
            "move" => Self::Change(Change::Place(said(body)?)),
            "top" => Self::Change(Change::Top(said(body)?)),
            "titlebar" => Self::Bar(said(body)?),
            "hold" => Self::Hold(said(body)?),
            "zoom" => Self::Zoom,
            "badge" => Self::Mark(Mark::Badge(said(body)?)),
            "progress" => Self::Mark(Mark::Progress(said(body)?)),
            "open" => Self::open(body)?,
            "visit" => Self::Visit(said(body)?),
            "signin" => Self::SignIn(said(body)?),
            "windows" => Self::Windows,
            "hearwindows" => Self::HearWindows,
            "send" => Self::send(body)?,
            "take" => Self::Take,
            "took" => Self::took(number, body)?,
            "dropped" => Self::Dropped,
            "print" => Self::Print,
            "close" => Self::Close,
            "newer" => Self::Newer,
            "update" => Self::Update,
            "closing" => Self::Closing(said(body)?),
            _ if name.starts_with("link") => Self::Link(link::Asked::read(name, number)?),
            _ if name.starts_with("fetch") => Self::Fetch(fetch::Asked::read(name, number, body)?),
            _ => {
                let question = programs::Question::read(name, number, body)?;
                Self::Program(Box::new(question))
            }
        })
    }
}

impl Asked {}

#[cfg(test)]
mod tests;
