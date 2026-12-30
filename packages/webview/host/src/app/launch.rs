//! What the app is opened with: files, or a link of its own such as `notes://item/3`. Any page in a browser can open such a link, so it is
//! only text for the page of the app, and nothing here does anything because of it.
use std::ffi::OsString;
use std::fmt::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use serde::{Deserialize, Serialize};

use crate::host::asked::Launched;
use crate::names::{Ending, Place, Scheme};
use crate::window::ADDRESS;

/// The window is not shown until the page or the person asks for it.
pub const HIDDEN: &str = "--hidden";
/// What comes next is a link, and all else is left alone: whoever writes a link could put a quotation mark into it, and Windows would then
/// make several words of it. None of them may become a file that the page is given.
const LINK: &str = "--link";
/// The same before what a notification of Windows was given (`notices/windows.rs`).
#[cfg(windows)]
pub const NOTICE: &str = "--notice";
/// Before the address of a page of the app. The entries in the menu of its icon (`shortcuts` of the manifest) have it.
pub const OPEN: &str = "--open=";
/// Before the number of an entry of the app in the menu of a file. Windows would change an address: it has `%`.
const MENU: &str = "--file-menu=";

#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub struct Launch {
    pub paths: Vec<PathBuf>,
    pub links: Vec<String>,
    /// Anybody can write this, so it is looked at (`About::has_page`) before it is opened.
    pub open: Option<String>,
    /// Which entry of `fileMenu` was chosen for the files.
    pub menu: Option<usize>,
    /// The person has pressed this notification.
    #[cfg(windows)]
    #[serde(default)]
    pub notice: Option<String>,
    /// The person has only logged in.
    pub is_hidden: bool,
}
impl Launch {
    /// `words`: what comes behind the name of the program.
    pub fn read(words: impl IntoIterator<Item = OsString>) -> Self {
        let mut words = words.into_iter().peekable();
        if words.next_if(|word| word == LINK).is_some() {
            let link = words.next().and_then(|link| link.into_string().ok());
            return Self {
                links: link.into_iter().collect(),
                ..Self::default()
            };
        }
        #[cfg(windows)]
        if words.next_if(|word| word == NOTICE).is_some() {
            return Self {
                notice: words.next().and_then(|link| link.into_string().ok()),
                ..Self::default()
            };
        }
        let mut launch = Self::default();
        for word in words {
            let after = |what| word.to_str().and_then(|word| word.strip_prefix(what));
            if word == HIDDEN {
                launch.is_hidden = true;
            } else if let Some(open) = after(OPEN) {
                launch.open = Some(open.to_owned());
            } else if let Some(menu) = after(MENU) {
                launch.menu = menu.parse().ok();
            } else {
                let path = std::path::absolute(&word).unwrap_or_else(|_| word.into());
                launch.paths.push(path);
            }
        }
        launch
    }
    pub fn of(paths: Vec<PathBuf>, links: Vec<String>) -> Self {
        Self {
            paths,
            links,
            ..Self::default()
        }
    }
    pub fn is_plain(&self) -> bool {
        #[cfg(windows)]
        if self.notice.is_some() {
            return false;
        }
        self.paths.is_empty() && self.links.is_empty() && self.open.is_none() && self.menu.is_none()
    }
}

/// The files that the app opens, and the page of it that does so.
#[derive(Deserialize)]
pub struct Kind {
    endings: Vec<Ending>,
    page: Option<Place>,
}
/// The first page, unless the app has another one for such files.
pub fn page_for_file(kinds: &[Kind], path: &Path) -> String {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let name = name.to_lowercase();
    let is_it = |ending: &Ending| {
        let before = name.strip_suffix(&ending.as_ref().to_lowercase());
        before.is_some_and(|before| before.ends_with('.'))
    };
    let kind = kinds.iter().find(|kind| kind.endings.iter().any(is_it));
    let page = kind.and_then(|kind| kind.page.as_ref());
    page.map_or("/", AsRef::as_ref).to_owned()
}

/// Links that begin with `scheme`, and the page that gets them.
#[derive(Deserialize)]
pub struct Links {
    scheme: Scheme,
    /// With `%s` where the link goes.
    page: Place,
}
/// As long as Windows lets it be.
const LONGEST: usize = 32_767;
/// Nothing for a link that is not one of the app.
pub fn page_for_link(all: &[Links], link: &str) -> Option<String> {
    if link.len() > LONGEST || link.contains(char::is_control) {
        return None;
    }
    let (scheme, _) = link.split_once(':')?;
    let is_it = |links: &&Links| links.scheme.as_ref().eq_ignore_ascii_case(scheme);
    let links = all.iter().find(is_it)?;
    Some(links.page.as_ref().replacen("%s", &in_address(link), 1))
}
/// As `encodeURIComponent` does it, so that nothing in it can be read as a part of the address.
fn in_address(text: &str) -> String {
    let mut all = String::new();
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.~".contains(&byte) {
            all.push(byte.into());
        } else {
            // A text takes whatever is written into it
            let _ = write!(all, "%{byte:02X}");
        }
    }
    all
}

/// What a new window begins with, or what one that is there gets.
pub struct Begin {
    /// Where it is in the app, such as `/open`, or its whole address.
    pub page: String,
    pub paths: Vec<PathBuf>,
}
impl Begin {
    pub fn at(page: String) -> Self {
        let paths = vec![];
        Self { page, paths }
    }
    pub fn address(&self) -> String {
        let way = self.page.strip_prefix('/');
        way.map_or_else(|| self.page.clone(), |way| format!("{ADDRESS}{way}"))
    }
}
/// What the window was opened with, first and later, until the page takes it.
#[derive(Default)]
pub struct Launches(Mutex<(Option<Launched>, Vec<Launched>)>);
impl Launches {
    pub fn add(&self, launched: Launched) {
        let mut all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        all.1.push(launched);
    }
    /// A page that was loaded again gets the last one again, as in a browser: it would have lost its files.
    pub fn take(&self, is_new: bool) -> Vec<Launched> {
        let mut all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let (last, waiting) = &mut *all;
        let mut taken = std::mem::take(waiting);
        if let Some(newest) = taken.last().cloned() {
            let before = last.replace(newest).filter(|_| is_new);
            taken.splice(0..0, before);
        } else if is_new {
            taken.extend(last.clone());
        }
        taken
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::files::Files;

    pub(super) fn read(words: &[&str]) -> Launch {
        Launch::read(words.iter().map(OsString::from))
    }

    #[test]
    fn a_link_brings_no_files_with_it() {
        let with = read(&["--link", "notes:a", "/etc/passwd", "--hidden"]);
        assert_eq!(with.links, ["notes:a"]);
        assert!(with.paths.is_empty() && !with.is_hidden);
        assert!(read(&["--link"]).is_plain());
        // Only as the first word, where the system has it
        let files = read(&["/a.txt", "--link", "--hidden"]);
        assert_eq!(files.paths.len(), 2);
        assert!(files.links.is_empty() && files.is_hidden);
    }

    #[test]
    fn an_entry_of_a_menu_is_told_from_the_files() {
        let launch = read(&["--hidden", "--open=/new?a=b", "--file-menu=1", "a.txt"]);
        assert!(launch.is_hidden);
        assert_eq!(launch.open.as_deref(), Some("/new?a=b"));
        assert_eq!(launch.menu, Some(1));
        assert_eq!(launch.paths, [std::path::absolute("a.txt").unwrap()]);
        let with = read(&["--link", "notes:a", "--open=/new", "--file-menu=1"]);
        assert!(with.open.is_none() && with.menu.is_none());
    }

    #[test]
    fn a_link_is_only_a_text_in_the_address_of_its_page() {
        let all = json!([
            { "scheme": "notes", "page": "/open?link=%s&again=%s" },
            { "scheme": "web+notes", "page": "/#%s" }
        ]);
        let all: Vec<Links> = serde_json::from_value(all).unwrap();
        let page = |link: &str| page_for_link(&all, link);
        assert_eq!(
            page("notes://a?b=%s&c#\"メ").unwrap(),
            "/open?link=notes%3A%2F%2Fa%3Fb%3D%25s%26c%23%22%E3%83%A1&again=%s"
        );
        assert_eq!(page("WEB+Notes:x").unwrap(), "/#WEB%2BNotes%3Ax");
        for wrong in ["", "notes", "note:a", "https://a", "notes:a\nb", " notes:a"] {
            assert!(page(wrong).is_none(), "{wrong}");
        }
        assert!(page(&format!("notes:{}", "a".repeat(LONGEST))).is_none());
        let elsewhere = json!({ "scheme": "notes", "page": "https://a/%s" });
        assert!(serde_json::from_value::<Links>(elsewhere).is_err());
    }

    #[test]
    fn a_file_goes_to_the_page_for_its_kind() {
        let kinds = json!([
            { "type": "a/b", "endings": ["txt", "tar.gz"], "page": "/open" },
            { "type": "a/c", "endings": ["md"] }
        ]);
        let kinds: Vec<Kind> = serde_json::from_value(kinds).unwrap();
        for (name, page) in [
            ("/a/b.TXT", "/open"),
            ("/a/b.tar.gz", "/open"),
            ("/a/b.gz", "/"),
            ("/a/txt", "/"),
            ("/a/b.md", "/"),
        ] {
            assert_eq!(page_for_file(&kinds, Path::new(name)), page, "{name}");
        }
    }

    #[test]
    fn a_launch_is_taken_once_and_again_when_the_page_is_loaded_again() {
        let launches = Launches::default();
        let add = |page: &str| {
            let begin = Begin::at(page.to_owned());
            launches.add(Launched::new(&Files::default(), begin));
        };
        let take = |is_new| {
            let all = launches.take(is_new).into_iter();
            all.map(|launched| launched.target).collect::<Vec<_>>()
        };
        let none: [String; 0] = [];
        assert_eq!(take(true), none);
        add("/a");
        assert_eq!(take(true), ["/a"]);
        assert_eq!(take(false), none);
        add("/b");
        add("/c");
        assert_eq!(take(false), ["/b", "/c"]);
        assert_eq!(take(true), ["/c"]);
        add("/d");
        assert_eq!(take(true), ["/c", "/d"]);
    }
}
