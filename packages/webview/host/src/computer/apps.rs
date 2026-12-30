//! The apps that the person has open (`apps`): what they are called, and which one is in front. No titles of windows, for they have the names
//! of files and people in them, and nothing that ends or changes another app.
use serde::Serialize;

/// One of `openApps()` of `src/inPage.ts`.
#[derive(Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct App {
    /// What the system knows it by, such as `com.apple.Safari`, `chrome.exe` or `org.mozilla.firefox`. It is the same in every language.
    id: String,
    name: String,
    /// Nothing where the system does not tell.
    is_front: Option<bool>,
}
/// Each app once, however many windows it has.
pub fn read() -> std::io::Result<Vec<App>> {
    Ok(once(all()?))
}
fn once(all: Vec<App>) -> Vec<App> {
    let mut apps: Vec<App> = vec![];
    for app in all {
        match apps.iter_mut().find(|one| one.id == app.id) {
            Some(one) => one.is_front = one.is_front.max(app.is_front),
            None => apps.push(app),
        }
    }
    apps.sort_by_cached_key(|app| app.name.to_lowercase());
    apps
}

/// Those that the Dock shows.
#[cfg(target_os = "macos")]
#[expect(clippy::unnecessary_wraps, reason = "the other systems can fail")]
fn all() -> std::io::Result<Vec<App>> {
    use objc2_app_kit::{NSApplicationActivationPolicy, NSWorkspace};
    // This is no thread of the system, and what it hands out would stay
    Ok(objc2::rc::autoreleasepool(|_| {
        let place = NSWorkspace::sharedWorkspace();
        let front = place.frontmostApplication();
        let front = front.map(|app| app.processIdentifier());
        let apps = place.runningApplications();
        let shown = apps
            .iter()
            .filter(|app| app.activationPolicy() == NSApplicationActivationPolicy::Regular);
        shown
            .filter_map(|app| {
                let name = app.localizedName()?.to_string();
                Some(App {
                    id: app
                        .bundleIdentifier()
                        .map_or_else(|| name.clone(), |id| id.to_string()),
                    name,
                    is_front: Some(Some(app.processIdentifier()) == front),
                })
            })
            .collect()
    }))
}

/// Those that the taskbar shows.
#[cfg(windows)]
use on_windows::all;
#[cfg(windows)]
mod on_windows {
    use std::ffi::c_void;
    use std::io::Result;
    use std::path::Path;
    use std::ptr::null_mut;

    use windows_sys::Win32::Foundation::{CloseHandle, HWND, LPARAM};
    use windows_sys::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
        QueryFullProcessImageNameW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumChildWindows, EnumWindows, GW_OWNER, GWL_EXSTYLE, GetForegroundWindow, GetShellWindow,
        GetWindow, GetWindowLongPtrW, GetWindowTextLengthW, GetWindowThreadProcessId,
        IsWindowVisible, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
    };
    use windows_sys::core::BOOL;

    use super::App;

    /// Has the windows of the apps from the store.
    const FRAME: &str = "ApplicationFrameHost.exe";

    #[expect(clippy::unnecessary_wraps, reason = "the other systems can fail")]
    pub fn all() -> Result<Vec<App>> {
        let mut windows: Vec<HWND> = vec![];
        // SAFETY: `add` is called only until this comes back, and gets the list
        unsafe { EnumWindows(Some(add), (&raw mut windows) as LPARAM) };
        // SAFETY: these two take nothing
        let (front, desktop) = unsafe { (GetForegroundWindow(), GetShellWindow()) };
        let shown = windows.into_iter().filter(|window| *window != desktop);
        Ok(shown
            .filter(|window| is_shown(*window))
            .filter_map(|window| {
                let path = program(window)?;
                let file = Path::new(&path);
                Some(App {
                    id: file.file_name()?.to_str()?.to_owned(),
                    name: described(&path)
                        .or_else(|| Some(file.file_stem()?.to_str()?.to_owned()))?,
                    is_front: Some(window == front),
                })
            })
            .collect())
    }
    /// # Safety `list` is a list of windows that nobody else uses now.
    unsafe extern "system" fn add(window: HWND, list: LPARAM) -> BOOL {
        let list = list as *mut Vec<HWND>;
        // SAFETY: it is given so
        unsafe { (*list).push(window) };
        1
    }
    /// As the taskbar chooses them.
    fn is_shown(window: HWND) -> bool {
        // An app of the store that sleeps has a window that is there and is not drawn
        let mut cloaked: u32 = 0;
        // SAFETY: a window that is gone has no text and is not visible, and there is room for the number
        unsafe {
            DwmGetWindowAttribute(
                window,
                DWMWA_CLOAKED.cast_unsigned(),
                (&raw mut cloaked).cast(),
                4,
            );
            let kind = GetWindowLongPtrW(window, GWL_EXSTYLE);
            let has = |one: u32| kind & isize::try_from(one).unwrap_or_default() != 0;
            let is_own = GetWindow(window, GW_OWNER).is_null() && !has(WS_EX_TOOLWINDOW);
            IsWindowVisible(window) != 0
                && cloaked == 0
                && GetWindowTextLengthW(window) > 0
                && (is_own || has(WS_EX_APPWINDOW))
        }
    }
    fn program(window: HWND) -> Option<String> {
        let path = program_of(process(window))?;
        if !path.ends_with(FRAME) {
            return Some(path);
        }
        let mut inside: Vec<HWND> = vec![];
        // SAFETY: as in `all`
        unsafe { EnumChildWindows(window, Some(add), (&raw mut inside) as LPARAM) };
        let mut inside = inside.into_iter().map(process).filter_map(program_of);
        inside.find(|path| !path.ends_with(FRAME))
    }
    fn process(window: HWND) -> u32 {
        let mut process = 0;
        // SAFETY: there is room for the number, which stays 0 when the window is gone
        unsafe { GetWindowThreadProcessId(window, &raw mut process) };
        process
    }
    /// Nothing for what Windows does not let anyone look at.
    fn program_of(process: u32) -> Option<String> {
        let mut path = vec![0; 32_768];
        let mut length = 32_768;
        // SAFETY: `length` says how much room there is, and the process is let go of
        let is_known = unsafe {
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, process);
            if process.is_null() {
                return None;
            }
            let is_known = QueryFullProcessImageNameW(
                process,
                PROCESS_NAME_WIN32,
                path.as_mut_ptr(),
                &raw mut length,
            );
            CloseHandle(process);
            is_known != 0
        };
        let path = path.get(..length as usize)?;
        is_known.then(|| String::from_utf16_lossy(path))
    }

    /// What the maker wrote into the program: `Google Chrome` for `chrome.exe`. The Task Manager shows the same.
    fn described(path: &str) -> Option<String> {
        let path: Vec<u16> = path.encode_utf16().chain([0]).collect();
        // SAFETY: there is a path that ends
        let size = unsafe { GetFileVersionInfoSizeW(path.as_ptr(), null_mut()) };
        // Of numbers with 4 bytes, as it wants to lie
        let mut about = vec![0_u32; (size as usize).div_ceil(4)];
        if size == 0 {
            return None;
        }
        // SAFETY: there is as much room as `size` says
        let is_read =
            unsafe { GetFileVersionInfoW(path.as_ptr(), 0, size, about.as_mut_ptr().cast()) };
        if is_read == 0 {
            return None;
        }
        let languages = value(&about, r"\VarFileInfo\Translation")?;
        // SAFETY: `value` gives what lies in `about`, and how many bytes there are
        let languages =
            unsafe { std::slice::from_raw_parts(languages.0.cast::<[u16; 2]>(), languages.1 / 4) };
        languages.iter().find_map(|[language, letters]| {
            let name = format!(r"\StringFileInfo\{language:04x}{letters:04x}\FileDescription");
            let (text, length) = value(&about, &name)?;
            // SAFETY: as above. For a text it says how many letters there are
            let text = unsafe { std::slice::from_raw_parts(text.cast::<u16>(), length) };
            let text = String::from_utf16_lossy(text);
            let text = text.trim_end_matches('\0').trim();
            (!text.is_empty()).then(|| text.to_owned())
        })
    }
    fn value(about: &[u32], name: &str) -> Option<(*const c_void, usize)> {
        let name: Vec<u16> = name.encode_utf16().chain([0]).collect();
        let (mut at, mut length) = (null_mut(), 0);
        // SAFETY: `about` was filled by `GetFileVersionInfoW`, and the name ends
        let is_there = unsafe {
            VerQueryValueW(
                about.as_ptr().cast(),
                name.as_ptr(),
                &raw mut at,
                &raw mut length,
            )
        };
        (is_there != 0 && !at.is_null()).then_some((at.cast_const(), length as usize))
    }
}

#[cfg(target_os = "linux")]
fn all() -> std::io::Result<Vec<App>> {
    let known = on_linux::Known::read();
    // X11 is there on Wayland, too, and knows only the apps that are still made for it
    if std::env::var_os("WAYLAND_DISPLAY").is_some() {
        Ok(on_linux::started(&known))
    } else {
        on_linux::shown(&known).map_err(std::io::Error::other)
    }
}
#[cfg(target_os = "linux")]
mod on_linux {
    use gtk::gio::AppInfo;
    use gtk::gio::prelude::AppInfoExt;
    use x11rb::connection::Connection;
    use x11rb::protocol::xproto::{AtomEnum, ConnectionExt, Window};
    use x11rb::rust_connection::RustConnection;

    use super::App;

    type Failure = Box<dyn std::error::Error + Send + Sync>;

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
        let all = std::fs::read_dir("/proc").into_iter().flatten().flatten();
        let mut units: Vec<_> = all
            .filter_map(|one| std::fs::read_to_string(one.path().join("cgroup")).ok())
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
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_app_with_two_windows_is_there_once() {
        let app = |id: &str, is_front| App {
            id: id.into(),
            name: id.to_uppercase(),
            is_front,
        };
        let some = Some(false);
        let all = vec![
            app("b", some),
            app("a", some),
            app("b", Some(true)),
            app("a", some),
        ];
        assert_eq!(once(all), [app("a", some), app("b", Some(true))]);
        assert_eq!(once(vec![app("a", None)]), [app("a", None)]);
    }

    #[test]
    fn an_app_is_told_as_it_is_written() {
        let messages: serde_json::Value =
            serde_json::from_str(include_str!("../../../tests/messages.json")).unwrap();
        let app = App {
            id: "com.apple.Safari".into(),
            name: "Safari".into(),
            is_front: Some(true),
        };
        assert_eq!(serde_json::to_value([app]).unwrap(), messages["apps"]);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn the_units_of_a_desktop_have_the_id_of_the_app() {
        for (unit, id) in [
            (
                "app-gnome-org.mozilla.firefox-1234.scope",
                Some("org.mozilla.firefox"),
            ),
            ("app-flatpak-org.gimp.GIMP-77.scope", Some("org.gimp.GIMP")),
            ("app-org.kde.konsole-9.scope", Some("org.kde.konsole")),
            (
                r"app-gnome-google\x2dchrome-12.scope",
                Some("google-chrome"),
            ),
            ("app-org.kde.kate@5f3a.service", Some("org.kde.kate")),
            ("app-org.kde.kalendarac@autostart.service", None),
            ("dbus.service", None),
            ("init.scope", None),
        ] {
            assert_eq!(on_linux::id_in(unit).as_deref(), id, "{unit}");
        }
    }
}
