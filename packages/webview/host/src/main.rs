//! A window for a web app that is already built. Beside this program lie `page/`, with the app, `page.js`, with what is
//! added to it (`src/page.ts`), and `okeru.json`. `<this> [file…]` opens the app, with each file in a window of its own.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
mod asked;
mod files;
mod host;
mod icon;
mod page;
mod system;
mod window;

use page::Page;
use serde::Deserialize;
use std::cell::Cell;
use std::error::Error;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use window::{App, News};

/// `okeru.json`, which `src/pack.ts` wrote from the manifest of the web app.
#[derive(Deserialize)]
struct About {
    id: String,
    name: String,
    /// Where the picture is in the page.
    icon: Option<String>,
}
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
    let page = Page::new(beside.join("page"));
    let about: About = serde_json::from_slice(&std::fs::read(beside.join("okeru.json"))?)?;
    let added = std::fs::read_to_string(beside.join("page.js"))?;
    let paths: Vec<PathBuf> = std::env::args_os()
        .skip(1)
        .map(|path| std::path::absolute(&path).unwrap_or_else(|_| path.into()))
        .collect();

    let events = EventLoopBuilder::<News>::with_user_event().build();
    let icon = about.icon.and_then(|icon| icon::from_page(&page, &icon));
    let mut app = App::new(
        &about.id,
        about.name,
        icon,
        Arc::new(page),
        added,
        events.create_proxy(),
    )?;
    #[cfg(target_os = "macos")]
    let _menu = window::menu()?;
    let has_begun = Cell::new(!paths.is_empty());
    for path in paths {
        app.open(&events, Some(path))?;
    }
    events.run(move |event, target, flow| {
        *flow = ControlFlow::Wait;
        let open = |app: &mut App, path| {
            has_begun.set(true);
            if let Err(error) = app.open(target, path) {
                eprintln!("okeru-webview: {error}");
            }
        };
        match event {
            Event::UserEvent(news) => app.hear(news),
            Event::WindowEvent {
                window_id,
                event: WindowEvent::CloseRequested,
                ..
            } => app.ask_to_close(window_id),
            // A Mac tells of the files that are opened with the app this way
            Event::Opened { urls } => {
                for path in urls.iter().filter_map(|url| url.to_file_path().ok()) {
                    open(&mut app, Some(path));
                }
            }
            // Only now is it known that a Mac opened the app without a file
            Event::MainEventsCleared if !has_begun.get() => open(&mut app, None),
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
