//! A window for a web app that is already built. Beside this program lie `page/`, with the app, `page.js`, with what is
//! added to it (`src/page.ts`), and `okeru.json`. `<this> [file…]` opens the app, with each file in a window of its own.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
mod about;
mod allowed;
mod asked;
mod badge;
mod bounds;
#[cfg(not(windows))]
mod clipboard;
mod dev;
#[cfg(target_os = "linux")]
mod drag;
mod files;
mod host;
mod icon;
mod identity;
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
#[cfg(not(target_os = "macos"))]
mod single;
#[cfg(target_os = "macos")]
mod symbolic;
mod system;
#[cfg(target_os = "linux")]
mod tray;
mod window;
mod workers;

use about::About;
use launch::Launch;
use page::Page;
#[cfg(not(target_os = "macos"))]
use single::Begun;
use std::cell::Cell;
use std::error::Error;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use window::{App, News};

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
    let mut first = Launch::read(std::env::args_os().skip(1));

    #[cfg(not(target_os = "macos"))]
    let door = {
        match single::begin(&about.id, &system::kept_in(&about.id)?, &first) {
            Begun::First(door) => Some(door),
            Begun::Alone => None,
            Begun::HandedOver => return Ok(()),
        }
    };

    // Such as in a notification. It would be the name of the file
    #[cfg(target_os = "linux")]
    gtk::glib::set_application_name(about.name.as_ref());
    let events = EventLoopBuilder::<News>::with_user_event().build();
    #[cfg(not(target_os = "macos"))]
    if let Some(door) = door {
        let news = events.create_proxy();
        single::listen(door, move |launch| {
            news.send_event(News::Launch(launch)).is_ok()
        });
    }
    let mut app = App::new(&beside, about, Arc::new(page), added, events.create_proxy())?;
    menus::listen(events.create_proxy());
    #[cfg(target_os = "macos")]
    app.show_menu(None);
    #[cfg(target_os = "macos")]
    quit::ask_first(events.create_proxy())?;
    let has_begun = Cell::new(!first.is_plain());
    if has_begun.get() {
        app.launch(&events, std::mem::take(&mut first))?;
    }
    events.run(move |event, target, flow| {
        *flow = ControlFlow::Wait;
        let launch = |app: &mut App, launch| {
            has_begun.set(true);
            if let Err(error) = app.launch(target, launch) {
                eprintln!("okeru-webview: {error}");
            }
        };
        match event {
            Event::UserEvent(news) => {
                if let Err(error) = app.hear(target, news) {
                    eprintln!("okeru-webview: {error}");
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
                app.front = Some(window_id);
                #[cfg(target_os = "macos")]
                app.show_menu(Some(window_id));
                // The taskbar has a new button by then, if the window was hidden or is new
                #[cfg(windows)]
                app.show_marks();
            }
            // The Dock of a Mac
            Event::Reopen { .. } => app.show_all(),
            // A Mac tells of the files and the links that are opened with the app this way
            Event::Opened { urls } => {
                let (files, links): (Vec<_>, Vec<_>) =
                    urls.iter().partition(|url| url.scheme() == "file");
                let opened = Launch {
                    paths: files
                        .iter()
                        .filter_map(|url| url.to_file_path().ok())
                        .collect(),
                    links: links.iter().map(ToString::to_string).collect(),
                    is_hidden: false,
                };
                launch(&mut app, opened);
            }
            // Only now is it known that a Mac opened the app without a file
            Event::MainEventsCleared if !has_begun.get() => {
                launch(&mut app, std::mem::take(&mut first));
            }
            _ => {}
        }
        if has_begun.get() && app.is_done() {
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
