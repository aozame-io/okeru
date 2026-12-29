//! A window for a web app that is already built. Beside this program lie `page/`, with the app, `page.js`, with what is
//! added to it (`src/page.ts`), and `okeru.json`. `<this> [file…]` (`launch.rs`) opens the app, with each file in a window of its own.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
mod about;
mod allowed;
mod asked;
#[cfg(not(windows))]
mod clipboard;
mod dev;
#[cfg(target_os = "macos")]
mod dock;
#[cfg(target_os = "linux")]
mod drag;
mod files;
mod host;
mod icon;
#[cfg(windows)]
mod jump_list;
mod launch;
mod login;
mod menus;
#[cfg(test)]
mod messages;
mod names;
#[cfg(target_os = "macos")]
mod notified;
mod page;
mod placed;
#[cfg(target_os = "macos")]
mod quit;
#[cfg(target_os = "macos")]
mod services;
#[cfg(target_os = "linux")]
mod single;
#[cfg(windows)]
#[path = "single_windows.rs"]
mod single;
mod system;
#[cfg(target_os = "linux")]
mod tray;
mod window;
mod workers;

use about::About;
use launch::Launch;
use page::Page;
use std::cell::Cell;
use std::error::Error;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;
#[cfg(not(target_os = "macos"))]
use std::sync::atomic::{AtomicBool, Ordering};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use window::{App, Begin, News};

/// The one that removes the app says so (`src/installer/setup.nsi`).
#[cfg(windows)]
const FORGET: &str = "--forget";
/// The last window is closed.
#[cfg(not(target_os = "macos"))]
static IS_ENDING: AtomicBool = AtomicBool::new(false);

/// Beside the program, or where an app of a Mac has what belongs to it.
fn folder() -> Result<PathBuf, Box<dyn Error>> {
    let own = std::env::current_exe()?.canonicalize()?;
    let beside = own.parent().ok_or("the program lies nowhere")?;
    let inside = beside.join("../Resources");
    Ok(
        if cfg!(target_os = "macos") && inside.join("page.js").exists() {
            inside
        } else {
            beside.to_owned()
        },
    )
}

fn run() -> Result<(), Box<dyn Error>> {
    let beside = folder()?;
    let about: About = serde_json::from_slice(&std::fs::read(beside.join("okeru.json"))?)?;
    let page = Page::new(beside.join("page"));
    let added = std::fs::read_to_string(beside.join("page.js"))?;
    #[cfg(windows)]
    if std::env::args_os().any(|one| one == FORGET) {
        jump_list::forget();
        return Ok(());
    }
    let (launch, is_hidden) = Launch::read(std::env::args_os().skip(1));

    #[cfg(not(target_os = "macos"))]
    let place = single::place(&about.id, &system::kept_in(&about.id)?);
    #[cfg(not(target_os = "macos"))]
    if single::hand_over(&place, &launch) {
        return Ok(());
    }

    // Such as in a notification. It would be the name of the file
    #[cfg(target_os = "linux")]
    gtk::glib::set_application_name(about.name.as_ref());
    let events = EventLoopBuilder::<News>::with_user_event().build();
    #[cfg(not(target_os = "macos"))]
    {
        let news = events.create_proxy();
        single::listen(&place, move |launch| {
            // Whoever is told now would never open the files, so the other one does
            !IS_ENDING.load(Ordering::Relaxed) && news.send_event(News::Launch(launch)).is_ok()
        });
    }
    // Windows keeps it, and the app that `okeru-webview dev` opens is soon gone
    #[cfg(windows)]
    if about.dev.is_none() {
        jump_list::set(about.shortcuts.clone());
    }
    #[cfg(target_os = "macos")]
    let (entries, has_file_menu) = (about.shortcuts.clone(), !about.file_menu.is_empty());
    let mut app = App::new(&beside, about, Arc::new(page), added, events.create_proxy())?;
    app.is_hidden = is_hidden;
    menus::listen(events.create_proxy());
    #[cfg(target_os = "macos")]
    app.show_menu(None);
    #[cfg(target_os = "macos")]
    dock::set_menu(&entries)?;
    #[cfg(target_os = "macos")]
    quit::ask_first(events.create_proxy())?;
    #[cfg(target_os = "macos")]
    if has_file_menu {
        services::listen(events.create_proxy())?;
    }
    let begins = app.begins(launch);
    let has_begun = Cell::new(!begins.is_empty());
    for begin in begins {
        app.open(&events, begin)?;
    }
    events.run(move |event, target, flow| {
        *flow = ControlFlow::Wait;
        let open = |app: &mut App, path| {
            has_begun.set(true);
            if let Err(error) = app.open(target, Begin::from(path)) {
                eprintln!("okeru-webview: {error}");
            }
        };
        match event {
            Event::UserEvent(news) => {
                if let Err(error) = app.hear(target, news) {
                    eprintln!("okeru-webview: {error}");
                }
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
            } => {
                app.is_back(window_id);
                #[cfg(target_os = "macos")]
                app.show_menu(Some(window_id));
            }
            // The Dock of a Mac
            Event::Reopen { .. } => app.show_all(),
            // A Mac tells of the files that are opened with the app this way
            Event::Opened { urls } => {
                for path in urls.iter().filter_map(|url| url.to_file_path().ok()) {
                    open(&mut app, Some(path));
                }
            }
            #[cfg(target_os = "macos")]
            Event::MainEventsCleared if !has_begun.get() && services::awaited().is_some() => {
                *flow = services::awaited().map_or(ControlFlow::Poll, ControlFlow::WaitUntil);
            }
            // Only now is it known that a Mac opened the app without a file
            Event::MainEventsCleared if !has_begun.get() => open(&mut app, None),
            _ => {}
        }
        if has_begun.get() && app.is_done() {
            #[cfg(not(target_os = "macos"))]
            IS_ENDING.store(true, Ordering::Relaxed);
            *flow = ControlFlow::Exit;
        }
    })
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("okeru-webview: {error}");
            ExitCode::FAILURE
        }
    }
}
