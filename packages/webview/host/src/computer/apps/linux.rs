use std::{error, fs};

use gtk::gio::AppInfo;
use gtk::gio::prelude::AppInfoExt;
use x11rb::connection::Connection as _;
use x11rb::protocol::xproto::{AtomEnum, ConnectionExt as _, Window};
use x11rb::rust_connection::RustConnection;

use super::App;

type Failure = Box<dyn error::Error + Send + Sync>;

/// The apps that are installed: id, program and name in the language of the person.
pub struct Known(Vec<[String; 3]>);

impl Known {
    pub fn read() -> Self {
        let shown = AppInfo::all().into_iter().filter(AppInfoExt::should_show);
        Self(
            shown
                .filter_map(|app| {
                    let id = app.id()?;
                    let id = id.strip_suffix(".desktop").unwrap_or(&id).to_owned();
                    let program = app.executable()?;
                    let program = program.file_name().unwrap_or_default();
                    let program = program.to_string_lossy().into_owned();
                    Some([id, program, app.display_name().into()])
                })
                .collect(),
        )
    }

    /// `called`: the id, its last part (`Nautilus` of `org.gnome.Nautilus`) or the name of the program.
    fn named(&self, called: &str) -> Option<(String, String)> {
        let is = |one: &str| one.eq_ignore_ascii_case(called);
        let known = |fits: &dyn Fn(&[String; 3]) -> bool| self.0.iter().find(|app| fits(app));
        let found = known(&|[id, ..]| is(id))
            .or_else(|| known(&|[id, ..]| id.rsplit('.').next().is_some_and(is)))
            .or_else(|| known(&|[_, program, _]| is(program)));
        found.map(|[id, _, name]| (id.clone(), name.clone()))
    }
}

/// The windows that the taskbar of X11 has.
pub fn shown(known: &Known) -> Result<Vec<App>, Failure> {
    let (display, screen) = x11rb::connect(None)?;
    let root = display.setup().roots.get(screen).ok_or("no screen")?.root;
    let numbers = |window, name: &str| numbers(&display, window, name);
    let front = numbers(root, "_NET_ACTIVE_WINDOW")?.first().copied();
    let hidden = [
        "_NET_WM_STATE_SKIP_TASKBAR",
        "_NET_WM_WINDOW_TYPE_DESKTOP",
        "_NET_WM_WINDOW_TYPE_DOCK",
    ];
    let hidden = hidden.map(|name| atom(&display, name));
    let is_shown = |window: &Window| {
        let kinds = ["_NET_WM_STATE", "_NET_WM_WINDOW_TYPE"].map(|name| numbers(*window, name));
        // A window may close while it is looked at
        let mut kinds = kinds.into_iter().flat_map(Result::unwrap_or_default);
        !kinds.any(|kind| hidden.iter().flatten().any(|one| *one == kind))
    };
    let windows = numbers(root, "_NET_CLIENT_LIST")?.into_iter();
    Ok(windows
        .filter(is_shown)
        .filter_map(|window| {
            let class = class(&display, window)?;
            let (id, name) = known
                .named(&class)
                .unwrap_or_else(|| (class.clone(), class));
            Some(App {
                id,
                name,
                is_front: Some(front == Some(window)),
            })
        })
        .collect())
}

fn atom(display: &RustConnection, name: &str) -> Result<u32, Failure> {
    Ok(display.intern_atom(false, name.as_bytes())?.reply()?.atom)
}

/// Nothing where the window does not say it.
fn numbers(display: &RustConnection, window: Window, name: &str) -> Result<Vec<u32>, Failure> {
    let name = atom(display, name)?;
    let said = display.get_property(false, window, name, AtomEnum::ANY, 0, 10_000)?;
    Ok(said.reply()?.value32().into_iter().flatten().collect())
}

/// What the app calls its windows: two names that end with a 0, of which the second one is that of the app.
fn class(display: &RustConnection, window: Window) -> Option<String> {
    let said = display.get_property(false, window, AtomEnum::WM_CLASS, AtomEnum::ANY, 0, 1000);
    let said = said.ok()?.reply().ok()?.value;
    let mut names = said.split(|letter| *letter == 0);
    let class = String::from_utf8_lossy(names.nth(1)?).into_owned();
    (!class.is_empty()).then_some(class)
}

/// Wayland tells nobody of the windows of others. GNOME and KDE start each app in a unit of systemd that has its id.
pub fn started(known: &Known) -> Vec<App> {
    let all = fs::read_dir("/proc").into_iter().flatten().flatten();
    let mut units: Vec<_> = all
        .filter_map(|one| fs::read_to_string(one.path().join("cgroup")).ok())
        .filter_map(|text| Some(text.trim().rsplit_once('/')?.1.to_owned()))
        .collect();
    units.sort();
    units.dedup();
    units
        .iter()
        .filter_map(|unit| known.named(&id_in(unit)?))
        .map(|(id, name)| App {
            id,
            name,
            is_front: None,
        })
        .collect()
}

/// `app-gnome-org.mozilla.firefox-1234.scope`, `app-org.kde.konsole@5f3a.service`. A `-` in the id is written `\x2d`.
/// What begins at the login and has no window is `…@autostart.service`.
pub fn id_in(unit: &str) -> Option<String> {
    let unit = unit.strip_prefix("app-")?;
    let id = if let Some(unit) = unit.strip_suffix(".scope") {
        unit.rsplit_once('-')?.0
    } else {
        let (id, which) = unit.strip_suffix(".service")?.split_once('@')?;
        if which == "autostart" {
            return None;
        }
        id
    };
    Some(id.rsplit('-').next()?.replace("\\x2d", "-"))
}
