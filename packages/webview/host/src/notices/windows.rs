//! Windows keeps them, also those that wait for their time, while the app does not run. A press opens the program once more, as a link does,
//! and that one tells the one that runs. Any page in a browser can open such a link, so it has a word that nobody can guess, and which page
//! that is for lies in a file of the app.
//!
//! An app without a package has to be written into the registry before Windows shows its name (`AppUserModelId`). One from the Store says
//! all of it in its package (`src/installer/store.ts`), and Windows knows which app asks.
use std::error::Error;
use std::fmt::Write;
use std::hash::{BuildHasher, Hasher, RandomState};
use std::path::Path;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tao::event_loop::EventLoopProxy;
use windows::Data::Xml::Dom::XmlDocument;
use windows::Foundation::DateTime;
use windows::UI::Notifications::{
    NotificationSetting, ScheduledToastNotification, ToastNotification, ToastNotificationManager,
    ToastNotifier,
};
use windows::core::HSTRING;
use windows_registry::CURRENT_USER;
use wry::RequestAsyncResponder;

use super::{Notice, Shown};
use crate::app::about::About;
use crate::app::launch::NOTICE;
use crate::app::store;
use crate::files::write_beside;
use crate::host::answer::json;
use crate::names::{AppId, NoticeId, Place};
use crate::window::News;

const APPS: &str = r"Software\Classes\AppUserModelId";
const CLASSES: &str = r"Software\Classes";
/// In the folder where the app stores things, beside the pictures.
const KEPT: &str = "notices/ways.json";
/// Windows itself keeps 20 for each app, and more wait for their time.
const MOST: usize = 500;
/// Windows finds one again by its tag, which is of a group.
const GROUP: &str = "okeru";
/// From 1601, where Windows begins to count, to 1970.
const BEFORE_1970: Duration = Duration::from_hours(3_234_576);

/// Where a press leads: anywhere on it, and on each button.
#[derive(Deserialize, Serialize)]
struct Way {
    word: String,
    open: Option<String>,
    buttons: Vec<String>,
}
fn ways(folder: &Path) -> Vec<Way> {
    let text = std::fs::read(folder.join(KEPT)).unwrap_or_default();
    serde_json::from_slice(&text).unwrap_or_default()
}
/// Gives the word for it.
fn keep(folder: &Path, notice: &Notice) -> Result<String, Box<dyn Error>> {
    // `RandomState` begins with numbers from the system
    let some = || RandomState::new().build_hasher().finish();
    let word = format!("{:016x}{:016x}", some(), some());
    let text = |page: &Place| page.as_ref().to_owned();
    let way = Way {
        word: word.clone(),
        open: notice.open.as_ref().map(text),
        buttons: notice.buttons.iter().map(|one| text(&one.open)).collect(),
    };
    let mut all = ways(folder);
    all.push(way);
    let too_many = all.len().saturating_sub(MOST);
    all.drain(..too_many);
    std::fs::create_dir_all(folder.join("notices"))?;
    write_beside(&folder.join(KEPT), &serde_json::to_vec(&all)?)?;
    Ok(word)
}
/// The page for what the program was opened with, such as `okeru-0123:word/0`. For all else, a press only shows the app.
pub fn page_for(folder: &Path, link: &str) -> Option<Place> {
    let (_, rest) = link.split_once(':')?;
    let (word, button) = rest.split_once('/')?;
    let way = ways(folder).into_iter().find(|way| way.word == word)?;
    let button = button.parse::<usize>().ok();
    let page = button.and_then(|at| way.buttons.get(at)).cloned();
    page.or(way.open)?.try_into().ok()
}

/// The same for as long as the app has this id, also in a later version of this program: FNV-1a.
fn number_of(text: &str) -> String {
    let add = |hash: u64, byte: u8| (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3);
    let hash = text.bytes().fold(0xcbf2_9ce4_8422_2325, add);
    format!("{hash:016x}")
}
/// What the links of its notifications begin with. An id can be longer than Windows lets it be. The same as in `src/installer/store.ts`.
fn scheme(id: &AppId) -> String {
    format!("okeru-{}", number_of(id.as_str()))
}
/// So that Windows shows the name and the picture of the app, and opens it. It is of this person only.
fn sign_in(about: &About) -> Result<(), Box<dyn Error>> {
    let program = std::env::current_exe()?;
    let own = CURRENT_USER.create(format!(r"{APPS}\{}", about.id.as_str()))?;
    own.set_string("DisplayName", about.name.as_ref())?;
    let icon = program.with_file_name("icon.png");
    if icon.exists() {
        own.set_string("IconUri", icon.to_string_lossy())?;
    }
    let links = CURRENT_USER.create(format!(r"{CLASSES}\{}", scheme(&about.id)))?;
    links.set_string("", format!("URL:{}", about.name.as_ref()))?;
    links.set_string("URL Protocol", "")?;
    let command = format!("\"{}\" {NOTICE} \"%1\"", program.display());
    links
        .create(r"shell\open\command")?
        .set_string("", command)?;
    Ok(())
}
/// The app is being removed.
pub fn forget(id: &AppId) {
    if let Ok(notifier) = notifier(id) {
        take_waiting(&notifier, None);
    }
    let _ = ToastNotificationManager::History()
        .and_then(|shown| shown.ClearWithId(&HSTRING::from(id.as_str())));
    let _ = CURRENT_USER.remove_tree(format!(r"{APPS}\{}", id.as_str()));
    let _ = CURRENT_USER.remove_tree(format!(r"{CLASSES}\{}", scheme(id)));
}

fn notifier(id: &AppId) -> windows::core::Result<ToastNotifier> {
    if store::is_from() {
        ToastNotificationManager::CreateToastNotifier()
    } else {
        ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(id.as_str()))
    }
}
/// Those with this tag do not come any more, or none at all.
fn take_waiting(notifier: &ToastNotifier, tag: Option<&HSTRING>) {
    let Ok(waiting) = notifier.GetScheduledToastNotifications() else {
        return;
    };
    for one in waiting {
        if tag.is_none_or(|tag| one.Tag().is_ok_and(|own| own == *tag)) {
            let _ = notifier.RemoveFromSchedule(&one);
        }
    }
}

/// As a text in XML, which cannot have some letters at all.
fn safe(text: &str) -> String {
    let mut all = String::new();
    for letter in text.chars() {
        match letter {
            '&' => all.push_str("&amp;"),
            '<' => all.push_str("&lt;"),
            '>' => all.push_str("&gt;"),
            '"' => all.push_str("&quot;"),
            '\n' | '\t' => all.push(letter),
            '\0'..='\u{1f}' | '\u{fffe}' | '\u{ffff}' => {}
            _ => all.push(letter),
        }
    }
    all
}
fn address_of(path: &Path) -> String {
    let path = path.to_string_lossy().replace('\\', "/");
    format!("file:///{}", path.replace('%', "%25").replace('#', "%23"))
}
/// <https://learn.microsoft.com/windows/apps/design/shell/tiles-and-notifications/toast-schema>
fn written(notice: &Notice, folder: &Path, link: &str) -> String {
    let mut text = format!(
        r#"<toast activationType="protocol" launch="{link}/"><visual><binding template="ToastGeneric"><text>{}</text><text>{}</text>"#,
        safe(notice.title.as_ref()),
        safe(notice.body.as_ref())
    );
    for (picture, place) in [(notice.icon, "appLogoOverride"), (notice.image, "hero")] {
        if let Some(picture) = picture {
            let from = safe(&address_of(&picture.path(folder)));
            // A text takes whatever is written into it
            let _ = write!(text, r#"<image placement="{place}" src="{from}"/>"#);
        }
    }
    text.push_str("</binding></visual><actions>");
    for (at, button) in notice.buttons.iter().enumerate() {
        let title = safe(button.title.as_ref());
        let _ = write!(
            text,
            r#"<action activationType="protocol" content="{title}" arguments="{link}/{at}"/>"#
        );
    }
    text.push_str("</actions>");
    if notice.silent {
        text.push_str(r#"<audio silent="true"/>"#);
    }
    text.push_str("</toast>");
    text
}

pub fn show(
    notice: &Notice,
    about: &About,
    folder: &Path,
    _: &EventLoopProxy<News>,
    then: RequestAsyncResponder,
) {
    then.respond(match show_now(notice, about, folder) {
        Ok(shown) => json(&shown),
        Err(error) => crate::host::answer::failed(&std::io::Error::other(error.to_string())),
    });
}
fn show_now(notice: &Notice, about: &About, folder: &Path) -> Result<Shown, Box<dyn Error>> {
    if !store::is_from() {
        sign_in(about)?;
    }
    let notifier = notifier(&about.id)?;
    // Before the first one Windows may not know the app, and says so
    if notifier
        .Setting()
        .is_ok_and(|setting| setting != NotificationSetting::Enabled)
    {
        return Ok(Shown::Refused);
    }
    let link = format!("{}:{}", scheme(&about.id), keep(folder, notice)?);
    let content = XmlDocument::new()?;
    content.LoadXml(&HSTRING::from(written(notice, folder, &link)))?;
    let (tag, group) = (
        HSTRING::from(number_of(notice.id.as_ref())),
        HSTRING::from(GROUP),
    );
    take_waiting(&notifier, Some(&tag));
    if let Some(at) = notice.at.filter(|_| notice.waits().is_some()) {
        let at = Duration::from_millis(at).saturating_add(BEFORE_1970);
        let at = DateTime {
            UniversalTime: i64::try_from(at.as_nanos() / 100)?,
        };
        let later = ScheduledToastNotification::CreateScheduledToastNotification(&content, at)?;
        later.SetTag(&tag)?;
        later.SetGroup(&group)?;
        notifier.AddToSchedule(&later)?;
    } else {
        let now = ToastNotification::CreateToastNotification(&content)?;
        now.SetTag(&tag)?;
        now.SetGroup(&group)?;
        notifier.Show(&now)?;
    }
    Ok(Shown::On)
}
/// It is not to be shown any more, whether it is there or waits for its time.
pub fn take_back(id: &NoticeId, about: &About, _: &EventLoopProxy<News>) {
    let tag = HSTRING::from(number_of(id.as_ref()));
    if let Ok(notifier) = notifier(&about.id) {
        take_waiting(&notifier, Some(&tag));
    }
    let group = HSTRING::from(GROUP);
    let _ = ToastNotificationManager::History().and_then(|shown| {
        if store::is_from() {
            shown.RemoveGroupedTag(&tag, &group)
        } else {
            shown.RemoveGroupedTagWithId(&tag, &group, &HSTRING::from(about.id.as_str()))
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_word_of_the_app_leads_to_a_page() {
        let folder = std::env::temp_dir().join(format!("okeru-ways-{}", std::process::id()));
        let text = r#"{"id":"a","title":"","body":"","silent":false,"open":"/a","buttons":[{"title":"b","open":"/b"}]}"#;
        let word = keep(&folder, &serde_json::from_str(text).unwrap()).unwrap();
        let page = |link: &str| page_for(&folder, link).map(|page| page.as_ref().to_owned());
        assert_eq!(page(&format!("okeru-0:{word}/")).as_deref(), Some("/a"));
        assert_eq!(page(&format!("okeru-0:{word}/0")).as_deref(), Some("/b"));
        assert_eq!(page("okeru-0:/admin/"), None);
        std::fs::remove_dir_all(folder).unwrap();
    }

    /// A package for the Store has the same (`tests/store.test.ts`).
    #[test]
    fn its_links_are_the_ones_of_its_package() {
        let id = "io.example.notes".to_owned().try_into().unwrap();
        assert_eq!(scheme(&id), "okeru-191c9b7775f26b2a");
    }

    #[test]
    fn nothing_that_is_said_becomes_a_part_of_the_notification() {
        assert_eq!(
            safe("<a b=\"&\">\u{1}\n"),
            "&lt;a b=&quot;&amp;&quot;&gt;\n"
        );
    }
}
