//! The desktop shows them (<https://specifications.freedesktop.org/notification-spec/latest/>). It shows one picture, and none at a later
//! time, so the app waits itself.
use std::cell::RefCell;
use std::collections::HashMap;
use std::path::Path;
use std::time::Duration;
use std::{io, mem};

use gtk::gio::{
    BusType, Cancellable, DBusCallFlags, DBusConnection, DBusSignalFlags, bus_get_sync,
};
use gtk::glib;
use gtk::glib::variant::ToVariant as _;
use gtk::glib::{ControlFlow, SourceId, Variant, timeout_add_local};
use tao::event_loop::EventLoopProxy;
use wry::RequestAsyncResponder;

use super::{Notice, Shown};
use crate::app::about::About;
use crate::host::answer::{failed, json};
use crate::names::{AppName, NoticeId, Place};
use crate::window::News;

const NAME: &str = "org.freedesktop.Notifications";
const PLACE: &str = "/org/freedesktop/Notifications";
/// A computer that sleeps does not count the time, so the clock is looked at now and then.
const LOOKS: Duration = Duration::from_secs(30);

/// Where a press on it goes: anywhere on it, and on each button.
struct Way(Option<Place>, Vec<Place>);

#[derive(Default)]
struct All {
    bus: Option<DBusConnection>,
    /// What the desktop calls those that it shows.
    shown: HashMap<NoticeId, u32>,
    ways: HashMap<u32, Way>,
    waiting: HashMap<NoticeId, SourceId>,
}

thread_local! {
    static ALL: RefCell<All> = RefCell::default();
}

/// The desktop is asked on the first use only.
fn bus(news: &EventLoopProxy<News>) -> Option<DBusConnection> {
    if let Some(bus) = ALL.with_borrow(|all| all.bus.clone()) {
        return Some(bus);
    }
    let bus = bus_get_sync(BusType::Session, Cancellable::NONE).ok()?;
    let news = news.clone();
    let listens = bus.subscribe_to_signal(
        Some(NAME),
        Some(NAME),
        None,
        Some(PLACE),
        None,
        DBusSignalFlags::NONE,
        move |signal| match signal.signal_name {
            "ActionInvoked" => {
                let Some((id, action)) = signal.parameters.get::<(u32, String)>() else {
                    return;
                };
                let page = ALL.with_borrow(|all| {
                    let Way(open, buttons) = all.ways.get(&id)?;
                    let button = action.parse::<usize>().ok().and_then(|at| buttons.get(at));
                    Some(button.cloned().or_else(|| open.clone()))
                });
                // Those of other apps come here too
                if let Some(page) = page {
                    let _ = news.send_event(News::Pressed(page));
                }
            }
            "NotificationClosed" => {
                if let Some((id, _)) = signal.parameters.get::<(u32, u32)>() {
                    ALL.with_borrow_mut(|all| {
                        all.ways.remove(&id);
                        all.shown.retain(|_, shown| *shown != id);
                    });
                }
            }
            _ => {}
        },
    );
    #[expect(clippy::mem_forget, reason = "for as long as the app runs")]
    mem::forget(listens);
    ALL.with_borrow_mut(|all| all.bus = Some(bus.clone()));
    Some(bus)
}

/// The text may have marks such as `<b>`, and what the page says is only text.
fn plain(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

pub fn show(
    notice: &Notice,
    about: &About,
    folder: &Path,
    news: &EventLoopProxy<News>,
    then: RequestAsyncResponder,
) {
    let app = &about.name;
    stop_waiting(&notice.id);
    if notice.waits().is_none() {
        return show_now(notice.clone(), app, folder, news, |said| match said {
            Ok(()) => then.respond(json(&Shown::On)),
            Err(why) => then.respond(failed(&io::Error::other(why))),
        });
    }
    let id = notice.id.clone();
    let (app, folder, news) = (app.clone(), folder.to_owned(), news.clone());
    let mut notice = Some(notice.clone());
    let first = notice.as_ref().and_then(Notice::waits).unwrap_or_default();
    let look = move || {
        if notice
            .as_ref()
            .is_some_and(|notice| notice.waits().is_some())
        {
            return ControlFlow::Continue;
        }
        if let Some(notice) = notice.take() {
            ALL.with_borrow_mut(|all| all.waiting.remove(&notice.id));
            show_now(notice, &app, &folder, &news, |_| ());
        }
        ControlFlow::Break
    };
    let source = timeout_add_local(first.clamp(Duration::from_millis(10), LOOKS), look);
    ALL.with_borrow_mut(|all| all.waiting.insert(id, source));
    then.respond(json(&Shown::On));
}

fn show_now(
    notice: Notice,
    app: &AppName,
    folder: &Path,
    news: &EventLoopProxy<News>,
    then: impl FnOnce(Result<(), String>) + 'static,
) {
    let Some(bus) = bus(news) else {
        return then(Err("this desktop shows no notifications".into()));
    };
    let before = ALL.with_borrow(|all| all.shown.get(&notice.id).copied());
    let numbers = (0..notice.buttons.len()).map(|at| at.to_string());
    let titles = notice
        .buttons
        .iter()
        .map(|one| one.title.as_ref().to_owned());
    let buttons = numbers.zip(titles).flat_map(|(at, title)| [at, title]);
    // This one is a press anywhere on it
    let actions: Vec<String> = ["default".to_owned(), String::new()]
        .into_iter()
        .chain(buttons)
        .collect();
    let mut hints: HashMap<&str, Variant> = HashMap::new();
    if let Some(picture) = notice.image.or(notice.icon) {
        let path = picture.path(folder).to_string_lossy().into_owned();
        hints.insert("image-path", path.to_variant());
    }
    if notice.silent {
        hints.insert("suppress-sound", true.to_variant());
    }
    let given = (
        app.as_ref(),
        before.unwrap_or(0),
        "",
        notice.title.as_ref(),
        plain(notice.body.as_ref()),
        actions,
        hints,
        -1_i32,
    );
    let keep = move |answer: Result<Variant, glib::Error>| {
        let answer = answer.map_err(|error| error.to_string());
        let shown = answer.map(|answer| answer.get::<(u32,)>());
        if let Ok(Some((shown,))) = shown {
            let buttons = notice.buttons.into_iter().map(|one| one.open);
            ALL.with_borrow_mut(|all| {
                all.ways.insert(shown, Way(notice.open, buttons.collect()));
                all.shown.insert(notice.id, shown);
            });
        }
        then(shown.map(|_| ()));
    };
    bus.call(
        Some(NAME),
        PLACE,
        NAME,
        "Notify",
        Some(&given.to_variant()),
        None,
        DBusCallFlags::NONE,
        -1,
        Cancellable::NONE,
        keep,
    );
}

fn stop_waiting(id: &NoticeId) {
    if let Some(source) = ALL.with_borrow_mut(|all| all.waiting.remove(id)) {
        source.remove();
    }
}

/// It is not to be shown any more, whether it is there or waits for its time.
pub fn take_back(id: &NoticeId, _: &About, _: &EventLoopProxy<News>) {
    stop_waiting(id);
    let there = ALL.with_borrow_mut(|all| Some((all.bus.clone()?, all.shown.remove(id)?)));
    if let Some((bus, shown)) = there {
        bus.call(
            Some(NAME),
            PLACE,
            NAME,
            "CloseNotification",
            Some(&(shown,).to_variant()),
            None,
            DBusCallFlags::NONE,
            -1,
            Cancellable::NONE,
            |_| (),
        );
    }
}
