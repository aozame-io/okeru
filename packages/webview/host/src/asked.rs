//! What a page asks of its window (`src/page.ts`). There are only these few things, and only those of `disk.rs` take a path.
use crate::allowed::What;
use crate::awake::Awake;
use crate::badge::Mark;
use crate::bounds::{Change, State, Wanted};
use crate::disk;
use crate::files::{FileNumber, Files};
use crate::guide::Look;
use crate::helper::Help;
use crate::identity::Verify;
use crate::launch::Begin;
use crate::mail::Handed;
use crate::menus::{Item, Popup, Shortcut, Tray, WhenClosed};
use crate::names::{
    Ending, EntryName, Failure, Keys, KindName, NoticeId, PageAddress, PageError, Pasted, Said,
    Sent, Suggested, WindowName,
};
use crate::network::Search;
use crate::notices::Notice;
use crate::page::plain;
use crate::programs;
use crate::secrets::{Named, Secret};
use crate::title_bar::{Bar, Hold};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::collections::VecDeque;
use std::hash::{BuildHasher, Hasher, RandomState};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use wry::http::{HeaderValue, Request, Response, StatusCode};

pub type Answer = Response<Cow<'static, [u8]>>;

/// A file as the page knows it.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Given {
    number: FileNumber,
    name: String,
    is_folder: bool,
}
impl Given {
    pub fn new(files: &Files, path: &Path) -> Self {
        Self::by_path(files, path, false)
    }
    /// What lies in a folder is given as the folder was.
    pub fn inside(files: &Files, folder: FileNumber, path: &Path) -> Self {
        Self::by_path(files, path, files.is_for_reading(folder))
    }
    pub fn by_path(files: &Files, path: &Path, is_for_reading: bool) -> Self {
        let number = if is_for_reading {
            files.give_for_reading(path)
        } else {
            files.give(path)
        };
        Self::numbered(number, path)
    }
    fn numbered(number: FileNumber, path: &Path) -> Self {
        let name = path.file_name().unwrap_or_default();
        Self {
            number,
            name: name.to_string_lossy().into_owned(),
            is_folder: path.is_dir(),
        }
    }
}
/// What the app was opened with, as the page knows it.
#[derive(Clone, Serialize)]
pub struct Launched {
    /// The page that is to show it.
    pub target: String,
    pub files: Vec<Given>,
}
impl Launched {
    /// Lets the page touch the files.
    pub fn new(files: &Files, begin: Begin) -> Self {
        let given = begin.paths.iter().map(|path| Given::new(files, path));
        Self {
            files: given.collect(),
            target: begin.page,
        }
    }
}
/// A window of the app, as a page has it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listed {
    pub id: WindowName,
    pub title: String,
    pub is_own: bool,
}

/// What another window has sent. The page gets this in one line, and then what was sent as it is.
#[derive(Serialize)]
pub struct Arrived {
    number: u64,
    files: Vec<Given>,
    #[serde(skip)]
    text: String,
}
impl Arrived {
    /// Lets the page touch the files that came with it.
    pub fn new(files: &Files, handed: Handed) -> Self {
        let given = handed.files.iter().map(|handle| {
            let number = files.take_over(handle);
            Given::numbered(number, &handle.path)
        });
        Self {
            number: handed.number,
            files: given.collect(),
            text: handed.text,
        }
    }
    pub fn told(&self) -> Answer {
        match serde_json::to_vec(self) {
            Ok(mut body) => {
                body.push(b'\n');
                body.extend_from_slice(self.text.as_bytes());
                answer(StatusCode::OK, "text/plain; charset=utf-8", body)
            }
            Err(error) => failed(&error.into()),
        }
    }
}
#[derive(Deserialize)]
pub struct Kind {
    pub name: KindName,
    pub endings: Vec<Ending>,
}
#[derive(Deserialize)]
pub struct Choice {
    pub saves: bool,
    pub several: bool,
    /// A folder, and not files.
    #[serde(default)]
    pub folder: bool,
    pub name: Suggested,
    pub kinds: Vec<Kind>,
    /// What a test has chosen already (`test` in `about.rs`). Any other app shows the dialog all the same.
    pub chosen: Option<Vec<PathBuf>>,
}

#[derive(Deserialize)]
pub struct Saying {
    pub text: Said,
    /// Whether there is a choice.
    pub asks: bool,
}

/// Something in a folder that the page was given.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Inside {
    pub name: EntryName,
    #[serde(default)]
    pub is_folder: bool,
    /// Made when it is not there.
    #[serde(default)]
    pub create: bool,
    /// A folder with all that is in it.
    #[serde(default)]
    pub recursive: bool,
}

#[derive(Deserialize)]
pub struct Login {
    pub wanted: bool,
    pub hidden: bool,
}

/// A part of a file. Nothing for its length is to the end.
#[derive(Clone, Copy, Default, Deserialize)]
pub struct Range {
    pub from: u64,
    pub length: Option<u64>,
}

/// Another window for a page of the app, and what that page is to have.
#[derive(Deserialize)]
pub struct Opening {
    pub address: PageAddress,
    #[serde(default)]
    pub place: Wanted,
    /// Those that are in what is sent. The other page may touch them from then on.
    #[serde(default)]
    pub files: Vec<FileNumber>,
}
/// As the web view of Windows would say it of a link: a page of the app gets a window, and the browser opens all others.
#[derive(Deserialize)]
pub struct Visit {
    pub address: PageAddress,
    #[serde(default)]
    pub place: Wanted,
}
#[derive(Deserialize)]
pub struct Sending {
    pub to: WindowName,
    #[serde(default)]
    pub files: Vec<FileNumber>,
}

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
    #[cfg(not(windows))]
    Copied,
    #[cfg(not(windows))]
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
    /// About programs of the computer.
    Program(Box<programs::Question>),
    /// Something of the web, or a part of it.
    Fetch(crate::fetch::Asked),
    /// To and from the helper (`link.rs`).
    Link(crate::link::Asked),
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
    Load(#[cfg_attr(not(windows), expect(dead_code, reason = "the others tell their page"))] bool),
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
    Notify(crate::notified::Notice),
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
/// What a question says in its address.
fn in_address<T: DeserializeOwned>(text: &str) -> Result<T, String> {
    said(
        plain(text)
            .ok_or("it is not written as an address")?
            .as_bytes(),
    )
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
            "choose" => Self::Choose(said(body)?),
            "list" => Self::List(number.parse()?),
            "within" => Self::Within(number.parse()?, said(body)?),
            "remove" => Self::Remove(number.parse()?, said(body)?),
            "way" => Self::Way(number.parse()?, said(body)?),
            "disk" => Self::Disk(said(body)?),
            #[cfg(not(windows))]
            "copied" => Self::Copied,
            #[cfg(not(windows))]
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
            _ if name.starts_with("link") => Self::Link(crate::link::Asked::read(name, number)?),
            _ if name.starts_with("fetch") => {
                Self::Fetch(crate::fetch::Asked::read(name, number, body)?)
            }
            _ => {
                let question = programs::Question::read(name, number, body)?;
                Self::Program(Box::new(question))
            }
        })
    }
}
impl Asked {
    fn open(body: &[u8]) -> Result<Self, String> {
        let (opening, data) = with_sent(body)?;
        Ok(Self::Open(opening, data))
    }
    fn send(body: &[u8]) -> Result<Self, String> {
        let (sending, data) = with_sent(body)?;
        Ok(Self::Send(sending, data.ok_or("nothing is sent")?))
    }
    fn took(number: &str, body: &[u8]) -> Result<Self, String> {
        let number = number.parse();
        let number = number.map_err(|_| "there is no number".to_owned())?;
        Ok(Self::Took(number, said(body)?))
    }
}
pub fn said<T: DeserializeOwned>(body: &[u8]) -> Result<T, String> {
    serde_json::from_slice(body).map_err(|error| error.to_string())
}
/// A line of JSON, and then what goes to another window. That is large, and stays as it is: as a text in the JSON, each of the two pages and
/// the window would have to write all of it anew.
fn with_sent<T: DeserializeOwned>(body: &[u8]) -> Result<(T, Option<Sent>), String> {
    let end = body.iter().position(|byte| *byte == b'\n');
    let (line, rest) = body.split_at(end.unwrap_or(body.len()));
    let sent = rest.get(1..).map(|sent| Sent::try_from(text(sent)?));
    Ok((said(line)?, sent.transpose()?))
}
fn text(body: &[u8]) -> Result<String, String> {
    String::from_utf8(body.to_vec()).map_err(|error| error.to_string())
}

pub fn answer(status: StatusCode, kind: &str, body: Vec<u8>) -> Answer {
    let mut answer = Response::new(Cow::Owned(body));
    *answer.status_mut() = status;
    if let Ok(kind) = kind.parse() {
        answer.headers_mut().insert("content-type", kind);
    }
    answer
}
pub fn json(value: &impl Serialize) -> Answer {
    match serde_json::to_vec(value) {
        Ok(body) => answer(StatusCode::OK, "application/json", body),
        Err(error) => failed(&error.into()),
    }
}
pub fn failed(error: &std::io::Error) -> Answer {
    let status = match error.kind() {
        std::io::ErrorKind::NotFound => StatusCode::NOT_FOUND,
        std::io::ErrorKind::PermissionDenied => StatusCode::FORBIDDEN,
        // A file where a folder was asked for, or the other way round
        std::io::ErrorKind::NotADirectory | std::io::ErrorKind::IsADirectory => {
            StatusCode::CONFLICT
        }
        // The file is not as the page knows it, or the person has pressed Cancel
        std::io::ErrorKind::ResourceBusy | std::io::ErrorKind::Interrupted => {
            StatusCode::PRECONDITION_FAILED
        }
        std::io::ErrorKind::DirectoryNotEmpty | std::io::ErrorKind::AlreadyExists => {
            StatusCode::UNPROCESSABLE_ENTITY
        }
        // This computer has nothing that could do it
        std::io::ErrorKind::Unsupported => StatusCode::NOT_IMPLEMENTED,
        std::io::ErrorKind::InvalidInput => StatusCode::BAD_REQUEST,
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    answer(status, "text/plain", error.to_string().into_bytes())
}

/// The word that only the page itself was given. A frame of another site in the page does not know it.
pub struct Pass(String);
impl Pass {
    /// Another one for each window. Nobody can guess it: `RandomState` begins with numbers from the system.
    pub fn new() -> Self {
        let some = || RandomState::new().build_hasher().finish();
        Self(format!("{:016x}{:016x}", some(), some()))
    }
    /// For the page.
    pub fn word(&self) -> &str {
        &self.0
    }
    pub fn is_with(&self, request: &Request<Vec<u8>>) -> bool {
        let given = request.headers().get(PASS);
        given.is_some_and(|given| given.as_bytes() == self.0.as_bytes())
    }
}
/// The header that has it.
const PASS: &str = "x-okeru";

/// What a page has asked last, and what it was told, for it asks once more when the answer has not come.
#[derive(Default)]
pub struct Once(Mutex<VecDeque<(HeaderValue, Option<Answer>)>>);
impl Once {
    /// How many are kept: far more than there are in the moment after which the page asks again.
    const LAST: usize = 500;
    /// How long an answer may be that is kept.
    const SHORT: usize = 1000;
    fn number(request: &Request<Vec<u8>>) -> Option<&HeaderValue> {
        request.headers().get("x-okeru-number")
    }
    fn last(&self) -> MutexGuard<'_, VecDeque<(HeaderValue, Option<Answer>)>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
    /// What to say to a question that has been here before. The window does it again only when it just looks something up.
    pub fn again(&self, name: &str, request: &Request<Vec<u8>>) -> Option<Answer> {
        let number = Self::number(request)?;
        let mut last = self.last();
        if let Some((_, kept)) = last.iter().find(|(known, _)| known == number) {
            let unknown = || {
                let why = "it is not known whether this was done";
                answer(StatusCode::TOO_EARLY, "text/plain", why.into())
            };
            return kept.clone().or_else(|| (!only_looks(name)).then(unknown));
        }
        if last.len() == Self::LAST {
            last.pop_front();
        }
        last.push_back((number.clone(), None));
        None
    }
    pub fn keep(&self, request: &Request<Vec<u8>>, answer: &Answer) {
        if answer.body().len() > Self::SHORT {
            return;
        }
        let mut last = self.last();
        let own = last
            .iter_mut()
            .rev()
            .find(|(known, _)| Some(known) == Self::number(request));
        if let Some((_, kept)) = own {
            *kept = Some(answer.clone());
        }
    }
}
/// Whether the window can do this twice.
fn only_looks(name: &str) -> bool {
    let (name, _) = name.split_once('/').unwrap_or((name, ""));
    matches!(
        name,
        "read"
            | "list"
            | "way"
            | "windows"
            | "screens"
            | "power"
            | "idle"
            | "system"
            | "device"
            | "apps"
            // The page before is gone by then in any case
            | "linkopen"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_question_is_heard_once() {
        let with = |number: &str| {
            let request = Request::builder().header("x-okeru-number", number);
            request.body(vec![]).unwrap()
        };
        let once = Once::default();
        let told = |name: &str, number: &str| {
            let answer = once.again(name, &with(number))?;
            Some((answer.status().as_u16(), answer.body().to_vec()))
        };
        let is_ok = |body| answer(StatusCode::OK, "text/plain", body);
        assert_eq!(told("write/3", "1-1"), None);
        assert_eq!(told("write/3", "1-2"), None);
        assert_eq!(told("write/3", "1-1").unwrap().0, 425);
        once.keep(&with("1-1"), &is_ok(vec![1]));
        assert_eq!(told("write/3", "1-1"), Some((200, vec![1])));
        once.keep(&with("1-2"), &is_ok(vec![1; 2000]));
        assert_eq!(told("write/3", "1-2").unwrap().0, 425);
        assert_eq!(told("read/3", "1-2"), None);
        assert!(once.again("write/3", &Request::new(vec![])).is_none());
    }

    #[test]
    fn only_the_few_questions_are_known() {
        assert!(
            matches!(Asked::read("read/3", b"{\"from\":0}"), Ok(Asked::Read(number, _)) if Ok(number) == "3".parse())
        );
        assert!(matches!(
            Asked::read("closing", b"true"),
            Ok(Asked::Closing(true))
        ));
        for unknown in ["", "read", "read/../a", "read/-1", "explode", "choose"] {
            assert!(Asked::read(unknown, b"").is_err(), "{unknown}");
        }
    }

    #[test]
    fn a_question_without_the_word_is_not_from_the_page() {
        let with = |word: &str| Request::builder().header(PASS, word).body(vec![]).unwrap();
        let pass = Pass::new();
        assert!(pass.is_with(&with(pass.word())));
        assert!(!pass.is_with(&with(Pass::new().word())));
        assert!(!pass.is_with(&Request::new(vec![])));
    }
}
