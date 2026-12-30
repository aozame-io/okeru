//! The bar of Linux, below the page: there it moves neither the page nor a title bar that the page paints.
use std::cell::RefCell;
use std::rc::Rc;

use gtk::gdk::ModifierType;
use gtk::gdk::keys::{Key, constants as keys};
use gtk::glib::Propagation;
use gtk::prelude::*;
use tao::event_loop::EventLoopProxy;
use tao::platform::unix::WindowExtUnix as _;
use tao::window::Window;
use webkit2gtk::{FindController, FindControllerExt as _, FindOptions, WebViewExt as _};
use wry::{WebView, WebViewExtUnix as _};

use super::Find;
use crate::window::News;

/// More are not counted, for that would hold up a long page.
const MOST: u32 = 10_000;

/// The keys that a page has left come to what the page lies in. The menus of the app have taken theirs before.
pub fn listen(window: &Window, news: &EventLoopProxy<News>) {
    let Some(room) = window.default_vbox() else {
        return;
    };
    let (id, news) = (window.id(), news.clone());
    room.connect_key_press_event(move |_, event| {
        let Some(find) = wanted(event.keyval(), event.state()) else {
            return Propagation::Proceed;
        };
        let _ = news.send_event(News::Find(id, find));
        Propagation::Stop
    });
}

/// As in the browsers of Linux.
fn wanted(key: Key, held: ModifierType) -> Option<Find> {
    // Num Lock and the like say nothing
    let held = held
        & (ModifierType::CONTROL_MASK
            | ModifierType::SHIFT_MASK
            | ModifierType::MOD1_MASK
            | ModifierType::SUPER_MASK);
    let has_shift = held.contains(ModifierType::SHIFT_MASK);
    let held = held - ModifierType::SHIFT_MASK;
    let again = if has_shift {
        Find::Previous
    } else {
        Find::Next
    };
    match key.to_lower() {
        keys::f if held == ModifierType::CONTROL_MASK && !has_shift => Some(Find::Open),
        keys::g if held == ModifierType::CONTROL_MASK => Some(again),
        keys::F3 if held.is_empty() => Some(again),
        _ => None,
    }
}

/// The words of the three buttons, for a mouse that stays on one and for whoever has the screen read out.
fn words(language: &str) -> [&'static str; 3] {
    match language.get(..2) {
        Some("ja") => ["前へ", "次へ", "閉じる"],
        Some("zh") => ["上一个", "下一个", "关闭"],
        _ => ["Previous", "Next", "Close"],
    }
}

pub struct Finder {
    bar: gtk::Box,
    entry: gtk::SearchEntry,
    seeks: Seeks,
}

/// Gives the web view what is written.
#[derive(Clone)]
struct Seeks {
    controller: FindController,
    /// What the web view looks for now.
    text: Rc<RefCell<String>>,
    count: gtk::Label,
}

impl Seeks {
    fn show(&self, entry: &gtk::SearchEntry, count: Option<u32>) {
        let said = match count {
            None => String::new(),
            Some(count) if count > MOST => format!("{MOST}+"),
            Some(count) => count.to_string(),
        };
        self.count.set_text(&said);
        let style = entry.style_context();
        if count == Some(0) {
            style.add_class("error");
        } else {
            style.remove_class("error");
        }
    }

    fn seek(&self, entry: &gtk::SearchEntry, find: Find) {
        let text = entry.text();
        if text.is_empty() {
            self.end();
            self.show(entry, None);
        } else if *self.text.borrow() != text.as_str() {
            text.as_str().clone_into(&mut self.text.borrow_mut());
            let how = FindOptions::CASE_INSENSITIVE | FindOptions::WRAP_AROUND;
            self.controller.search(&text, how.bits(), MOST);
            // What it tells of a search is only that there is something
            self.controller.count_matches(&text, how.bits(), MOST);
        } else if find == Find::Next {
            self.controller.search_next();
        } else if find == Find::Previous {
            self.controller.search_previous();
        }
    }

    /// What was found last stays selected.
    fn end(&self) {
        self.text.borrow_mut().clear();
        self.controller.search_finish();
    }
}

fn button(icon: &str, word: &str) -> gtk::Button {
    let button = gtk::Button::from_icon_name(Some(icon), gtk::IconSize::Menu);
    button.set_relief(gtk::ReliefStyle::None);
    button.set_focus_on_click(false);
    button.set_tooltip_text(Some(word));
    if let Some(told) = button.accessible() {
        told.set_name(word);
    }
    button
}

impl Finder {
    pub fn new(view: &WebView, _: bool, language: &str) -> Option<Self> {
        let web = view.webview();
        let room = web.parent()?.downcast::<gtk::Box>().ok()?;
        let seeks = Seeks {
            controller: web.find_controller()?,
            text: Rc::default(),
            count: gtk::Label::new(None),
        };
        seeks.count.style_context().add_class("dim-label");
        let entry = gtk::SearchEntry::new();
        entry.set_width_chars(30);
        let [back, on, close] = words(language);
        let back = button("go-up-symbolic", back);
        let on = button("go-down-symbolic", on);
        let close = button("window-close-symbolic", close);

        let bar = gtk::Box::new(gtk::Orientation::Horizontal, 4);
        // A theme paints a bar so, also where the window behind it has the color of the page
        bar.style_context().add_class("background");
        bar.set_border_width(0);
        let inside = gtk::Box::new(gtk::Orientation::Horizontal, 4);
        inside.set_border_width(4);
        inside.add(&entry);
        inside.add(&back);
        inside.add(&on);
        inside.add(&seeks.count);
        inside.pack_end(&close, false, false, 0);
        bar.pack_start(&inside, true, true, 0);
        room.pack_end(&bar, false, false, 0);

        entry.connect_search_changed({
            let seeks = seeks.clone();
            move |entry| {
                // It comes a moment later, and by then Enter may have looked for it already
                if *seeks.text.borrow() != entry.text().as_str() {
                    seeks.seek(entry, Find::Open);
                }
            }
        });
        entry.connect_activate({
            let seeks = seeks.clone();
            move |entry| seeks.seek(entry, Find::Next)
        });
        entry.connect_key_press_event({
            let seeks = seeks.clone();
            move |entry, event| {
                let is_enter = matches!(event.keyval(), keys::Return | keys::KP_Enter);
                if !is_enter || !event.state().contains(ModifierType::SHIFT_MASK) {
                    return Propagation::Proceed;
                }
                seeks.seek(entry, Find::Previous);
                Propagation::Stop
            }
        });
        for (button, find) in [(&back, Find::Previous), (&on, Find::Next)] {
            let (seeks, entry) = (seeks.clone(), entry.downgrade());
            button.connect_clicked(move |_| {
                if let Some(entry) = entry.upgrade() {
                    seeks.seek(&entry, find);
                }
            });
        }
        let ends = {
            let (seeks, bar, web) = (seeks.clone(), bar.downgrade(), web.downgrade());
            move || {
                seeks.end();
                if let Some(bar) = bar.upgrade() {
                    bar.hide();
                }
                if let Some(web) = web.upgrade() {
                    web.grab_focus();
                }
            }
        };
        entry.connect_stop_search({
            let ends = ends.clone();
            move |_| ends()
        });
        close.connect_clicked(move |_| ends());
        let shows = {
            let (seeks, entry) = (seeks.clone(), entry.downgrade());
            move |count: u32| {
                if let Some(entry) = entry.upgrade() {
                    seeks.show(&entry, Some(count));
                }
            }
        };
        seeks.controller.connect_counted_matches({
            let shows = shows.clone();
            move |_, count| shows(count)
        });
        seeks
            .controller
            .connect_failed_to_find_text(move |_| shows(0));
        Some(Self { bar, entry, seeks })
    }

    pub fn go(&self, _: &WebView, find: Find) {
        let is_open = self.bar.is_visible();
        if find == Find::Open || !is_open {
            self.bar.show_all();
            self.entry.grab_focus();
            self.entry.select_region(0, -1);
        }
        if is_open && find != Find::Open {
            self.seeks.seek(&self.entry, find);
        }
    }
}

/// Another web view may take the place of the one that was asked.
impl Drop for Finder {
    fn drop(&mut self) {
        // SAFETY: nobody else has a use for it. When the window has gone, it is gone already.
        unsafe { self.bar.destroy() };
    }
}
