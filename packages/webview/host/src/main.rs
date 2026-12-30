//! A window for a web app that is already built. Beside this program lie `page/`, with the app, `page.js`, with what is
//! added to it (`src/page.ts`), and `okeru.json`. `<this> [file…]` (`launch.rs`) opens the app, with each file in a window of its own.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
mod about;
mod allowed;
mod apps;
mod asked;
mod awake;
mod badge;
mod bluetooth;
mod bounds;
mod clipboard;
mod command;
mod connect;
mod dev;
mod device;
mod disk;
#[cfg(target_os = "macos")]
mod dock;
#[cfg(target_os = "linux")]
mod drag;
mod dropped;
mod fetch;
mod files;
mod find;
mod guide;
mod helper;
mod host;
mod icon;
mod identity;
mod idle;
#[cfg(windows)]
mod jump_list;
mod launch;
mod leaving;
mod link;
mod load;
mod log;
mod login;
mod mail;
mod menus;
#[cfg(test)]
mod messages;
mod names;
mod network;
mod notices;
#[cfg(target_os = "macos")]
mod notified;
mod os;
mod page;
mod paste;
mod placed;
mod power;
mod programs;
#[cfg(target_os = "macos")]
mod quit;
#[cfg(not(windows))]
mod recent;
#[cfg(not(target_os = "linux"))]
mod screen;
mod screens;
mod sealed;
mod secrets;
#[cfg(target_os = "macos")]
mod services;
mod settings;
#[cfg(not(target_os = "macos"))]
mod single;
mod sites;
#[cfg(windows)]
mod store;
#[cfg(target_os = "macos")]
mod symbolic;
mod system;
mod threads;
mod title_bar;
#[cfg(target_os = "linux")]
mod tray;
mod update;
mod usb;
mod window;
mod workers;

use about::About;
use launch::Launch;
use page::Page;
#[cfg(not(target_os = "macos"))]
use single::Begun;
use std::cell::Cell;
use std::error::Error;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::Arc;
#[cfg(not(target_os = "macos"))]
use std::sync::atomic::{AtomicBool, Ordering};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use window::{App, News};

/// The one that removes the app says so (`src/installer/setup.ts`). It has to be the first word: a link could have others in it.
#[cfg(windows)]
const FORGET: &str = "--forget";
/// The last window is closed.
#[cfg(not(target_os = "macos"))]
static IS_ENDING: AtomicBool = AtomicBool::new(false);

/// Beside the program, or where an app of a Mac has what belongs to it.
fn folder() -> Result<PathBuf, Box<dyn Error>> {
    let own = std::env::current_exe()?.canonicalize()?;
    let beside = own.parent().ok_or("the program lies nowhere")?;
    // Without `..`: what replaces the app looks for the app above it
    let inside = beside.with_file_name("Resources");
    Ok(
        if cfg!(target_os = "macos") && inside.join("page.js").exists() {
            inside
        } else {
            beside.to_owned()
        },
    )
}

/// What the program is begun for without a window: by the one that removes the app, or by the app that puts a newer version in.
#[cfg(windows)]
fn errand(about: &About, _: &Path) -> Option<Result<(), Box<dyn Error>>> {
    let is_one = std::env::args_os().nth(1).is_some_and(|one| one == FORGET);
    is_one.then(|| {
        command::forget(about.command.as_ref());
        notices::forget(&about.id);
        jump_list::forget(system::kept_in(&about.id).ok());
        Ok(())
    })
}
#[cfg(not(windows))]
fn errand(about: &About, beside: &Path) -> Option<Result<(), Box<dyn Error>>> {
    update::Finishing::asked().map(|finishing| finishing.run(about, beside))
}

/// The app goes on after it.
fn tell(done: Result<(), Box<dyn Error>>) {
    if let Err(error) = done {
        log::failed(&*error);
    }
}

fn launched(about: &About) -> Launch {
    let first = Launch::read(std::env::args_os().skip(1));
    // An app from the Store gets no arguments at the login
    #[cfg(windows)]
    if first.is_plain() && system::kept_in(&about.id).is_ok_and(|kept| store::is_hidden(&kept)) {
        return Launch {
            is_hidden: true,
            ..first
        };
    }
    #[cfg(not(windows))]
    let _ = about;
    first
}

/// What a Mac tells the app of, other than by its events.
#[cfg(target_os = "macos")]
struct Told {
    entries: Vec<about::Shortcut>,
    has_file_menu: bool,
    has_notices: bool,
}
#[cfg(target_os = "macos")]
impl Told {
    fn of(about: &About) -> Self {
        Self {
            entries: about.shortcuts.clone(),
            has_file_menu: !about.file_menu.is_empty(),
            has_notices: about.allow.contains(&allowed::What::Notifications),
        }
    }
    fn listen(&self, events: &tao::event_loop::EventLoop<News>) -> Result<(), Box<dyn Error>> {
        dock::set_menu(&self.entries)?;
        quit::ask_first(events.create_proxy())?;
        if self.has_notices {
            // The Mac may have opened the app for a press on one, and tells whoever listens by the time it has begun
            notified::center(&events.create_proxy());
        }
        if self.has_file_menu || self.has_notices {
            services::listen(events.create_proxy())?;
        }
        Ok(())
    }
}

fn run() -> Result<(), Box<dyn Error>> {
    let beside = folder()?;
    let about: About = serde_json::from_slice(&std::fs::read(beside.join("okeru.json"))?)?;
    if let Some(done) = errand(&about, &beside) {
        return done;
    }
    threads::allow(&about.allow);
    let page = Page::new(beside.join("page"));
    let added = std::fs::read_to_string(beside.join("page.js"))?;
    let mut first = launched(&about);

    #[cfg(not(target_os = "macos"))]
    let door = match single::begin(&about.id, &system::kept_in(&about.id)?, &first) {
        Begun::First(door) => Some(door),
        Begun::Alone => None,
        Begun::HandedOver => return Ok(()),
    };

    log::begin(&about, &system::kept_in(&about.id)?);
    // Such as in a notification. It would be the name of the file
    #[cfg(target_os = "linux")]
    gtk::glib::set_application_name(about.name.as_ref());
    let events = EventLoopBuilder::<News>::with_user_event().build();
    #[cfg(not(target_os = "macos"))]
    if let Some(door) = door {
        let news = events.create_proxy();
        single::listen(door, move |launch| {
            // Whoever is told now would never open the files, so the other one does
            !IS_ENDING.load(Ordering::Relaxed) && news.send_event(News::Launch(launch)).is_ok()
        });
    }
    // Windows keeps it, and the app that `okeru-webview dev` opens is soon gone
    #[cfg(windows)]
    if about.dev.is_none() {
        jump_list::set(about.shortcuts.clone(), system::kept_in(&about.id)?, vec![]);
    }
    #[cfg(target_os = "macos")]
    let told = Told::of(&about);
    let mut app = App::new(&beside, about, Arc::new(page), added, events.create_proxy())?;
    menus::listen(events.create_proxy());
    #[cfg(target_os = "macos")]
    {
        app.show_menu(None);
        told.listen(&events)?;
    }
    let has_begun = Cell::new(!first.is_plain());
    if has_begun.get() {
        app.launch(&events, std::mem::take(&mut first))?;
    }
    events.run(move |event, target, flow| {
        *flow = ControlFlow::Wait;
        let launch = |app: &mut App, launch| {
            has_begun.set(true);
            tell(app.launch(target, launch));
        };
        match event {
            Event::UserEvent(news) => {
                tell(app.hear(target, news));
                // A Mac may tell of a file only now
                if !app.is_done() {
                    has_begun.set(true);
                }
            }
            Event::WindowEvent {
                window_id,
                event: WindowEvent::CloseRequested,
                ..
            } => app.close_by_hand(window_id),
            Event::WindowEvent {
                window_id,
                event: WindowEvent::Focused(true),
                ..
            } => app.is_back(window_id),
            // The Dock of a Mac
            #[cfg(target_os = "macos")]
            Event::Reopen { .. } => {
                tell(app.reopen(target));
            }
            // A Mac tells of the files and the links that are opened with the app this way
            Event::Opened { urls } => {
                let (files, links): (Vec<_>, Vec<_>) =
                    urls.iter().partition(|url| url.scheme() == "file");
                let paths = files.iter().filter_map(|url| url.to_file_path().ok());
                let links = links.iter().map(ToString::to_string);
                launch(&mut app, Launch::of(paths.collect(), links.collect()));
            }
            #[cfg(target_os = "macos")]
            Event::MainEventsCleared if !has_begun.get() && services::awaited().is_some() => {
                *flow = services::awaited().map_or(ControlFlow::Poll, ControlFlow::WaitUntil);
            }
            // Only now is it known that a Mac opened the app without a file
            Event::MainEventsCleared if !has_begun.get() => {
                launch(&mut app, std::mem::take(&mut first));
            }
            // Also when Windows logs the person out
            Event::LoopDestroyed => {
                log::end();
                #[cfg(target_os = "linux")]
                skip_what_ends_libraries();
            }
            _ => {}
        }
        if has_begun.get() && app.is_done() {
            #[cfg(not(target_os = "macos"))]
            IS_ENDING.store(true, Ordering::Relaxed);
            // Before a newer version takes the place of this one: a program that still runs may hold files of it
            programs::wait();
            app.leave();
            *flow = ControlFlow::Exit;
        }
    })
}

/// Lets the program end without the ends of its libraries. A thread of `tao` (`linux/device.rs`) hears of each key that is pressed anywhere,
/// and goes on until the very last. Once libX11 has thrown its locks away, the next key would crash the app, which is all but gone:
/// it lies in the logs as a crash, and the end takes as long as the picture of its memory. `tao` has no way to do without that thread.
/// Of what the app itself has to do, nothing is left by then.
#[cfg(target_os = "linux")]
fn skip_what_ends_libraries() {
    extern "C" fn end() {
        // SAFETY: it only ends the process
        unsafe { libc::_exit(0) }
    }
    // What is asked for last is done first. If it cannot be had, the program ends as any other.
    // SAFETY: `end` stays, and does not unwind
    unsafe { libc::atexit(end) };
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            log::failed(&*error);
            log::end();
            ExitCode::FAILURE
        }
    }
}
