//! On X11, as every desktop there tells which window is in front. On Wayland no app may know that, or press keys for another.
use std::error::Error;
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};
use std::{env, process, thread};

use x11rb::connection::Connection as _;
use x11rb::protocol::Event;
use x11rb::protocol::xproto::{
    Atom, AtomEnum, ChangeWindowAttributesAux, ClientMessageEvent, ConnectionExt as _, EventMask,
    KEY_PRESS_EVENT, KEY_RELEASE_EVENT, KeyButMask, Window,
};
use x11rb::protocol::xtest::ConnectionExt as _;
use x11rb::rust_connection::RustConnection;
use x11rb::wrapper::ConnectionExt as _;

use super::Front;

type Outcome<T> = Result<T, Box<dyn Error>>;

/// As X11 knows the keys.
const V: u32 = 0x76;
const CONTROL: u32 = 0xffe3;

pub type Target = Window;

pub struct Others {
    x: Arc<X>,
    /// The window of another app that was in front last. 0 before there was one.
    last: Arc<AtomicU32>,
}

struct X {
    way: RustConnection,
    root: Window,
    active: Atom,
    process: Atom,
}

impl X {
    fn new() -> Outcome<Self> {
        let (way, screen) = x11rb::connect(None)?;
        let root = way.setup().roots.get(screen).ok_or("no screen")?.root;
        let named = |name: &str| -> Outcome<Atom> {
            Ok(way.intern_atom(false, name.as_bytes())?.reply()?.atom)
        };
        let (active, process) = (named("_NET_ACTIVE_WINDOW")?, named("_NET_WM_PID")?);
        way.xtest_get_version(2, 2)?.reply()?;
        let wanted = ChangeWindowAttributesAux::new().event_mask(EventMask::PROPERTY_CHANGE);
        way.change_window_attributes(root, &wanted)?.check()?;
        Ok(Self {
            way,
            root,
            active,
            process,
        })
    }

    fn number(&self, of: Window, what: Atom, kind: AtomEnum) -> Option<u32> {
        let asked = self.way.get_property(false, of, what, kind, 0, 1).ok()?;
        asked.reply().ok()?.value32()?.next()
    }

    /// None on a desktop where no window is in front.
    fn in_front(&self) -> Option<Window> {
        let window = self.number(self.root, self.active, AtomEnum::WINDOW);
        window.filter(|window| *window != 0)
    }

    fn other_in_front(&self) -> Option<Window> {
        let own = Some(process::id());
        let process = |window| self.number(window, self.process, AtomEnum::CARDINAL);
        self.in_front().filter(|window| process(*window) != own)
    }

    fn go(&self, to: Window) -> Outcome<()> {
        self.way.get_window_attributes(to)?.reply()?;
        // 2: the person wants it so. For any other the desktop may only let it blink
        let asked = ClientMessageEvent::new(32, to, self.active, [2, x11rb::CURRENT_TIME, 0, 0, 0]);
        let mask = EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY;
        self.way
            .send_event(false, self.root, mask, asked)?
            .check()?;
        Ok(())
    }

    /// The keys by which the person chose it would become a part of what is pressed.
    fn is_no_key_held(&self) -> Outcome<bool> {
        let held = self.way.query_pointer(self.root)?.reply()?.mask;
        let others = [
            KeyButMask::SHIFT,
            KeyButMask::CONTROL,
            KeyButMask::MOD1,
            KeyButMask::MOD4,
        ];
        Ok(others.iter().all(|key| !held.contains(*key)))
    }

    fn press(&self) -> Outcome<()> {
        let (first, last) = (self.way.setup().min_keycode, self.way.setup().max_keycode);
        let all = self
            .way
            .get_keyboard_mapping(first, last - first + 1)?
            .reply()?;
        let keys = usize::from(all.keysyms_per_keycode).max(1);
        let place = |key: u32| {
            let mut codes = (first..=last).zip(all.keysyms.chunks(keys));
            let found = codes.find(|(_, names)| names.contains(&key));
            found
                .map(|(code, _)| code)
                .ok_or("the keyboard has no such key")
        };
        let (control, letter) = (place(CONTROL)?, place(V)?);
        for (what, key) in [
            (KEY_PRESS_EVENT, control),
            (KEY_PRESS_EVENT, letter),
            (KEY_RELEASE_EVENT, letter),
            (KEY_RELEASE_EVENT, control),
        ] {
            self.way
                .xtest_fake_input(what, key, x11rb::CURRENT_TIME, self.root, 0, 0, 0)?;
        }
        self.way.sync()?;
        Ok(())
    }
}

impl Others {
    /// Looks from now on which app is in front. None where that cannot be known.
    pub fn new() -> Option<Self> {
        if env::var_os("WAYLAND_DISPLAY").is_some_and(|name| !name.is_empty()) {
            return None;
        }
        let x = Arc::new(X::new().ok()?);
        let last = Arc::new(AtomicU32::new(x.other_in_front().unwrap_or(0)));
        let (watched, seen) = (Arc::clone(&x), Arc::clone(&last));
        thread::spawn(move || {
            while let Ok(event) = watched.way.wait_for_event() {
                if let Event::PropertyNotify(changed) = event
                    && changed.atom == watched.active
                    && let Some(window) = watched.other_in_front()
                {
                    seen.store(window, Ordering::Relaxed);
                }
            }
        });
        Some(Self { x, last })
    }

    fn last(&self) -> Option<Window> {
        Some(self.last.load(Ordering::Relaxed)).filter(|window| *window != 0)
    }

    #[expect(clippy::unused_self, reason = "the other systems have to look")]
    pub fn may(&self) -> bool {
        true
    }

    #[expect(clippy::unused_self, reason = "the others are asked in the same way")]
    pub fn ask(&self) -> bool {
        true
    }

    /// The one that it goes to, if there is one.
    pub fn go(&self) -> Option<Target> {
        self.last().filter(|window| self.x.go(*window).is_ok())
    }

    /// Whether it helps shows the next look.
    pub fn again(&self, to: Target) {
        let _ = self.x.go(to);
    }

    pub fn front(&self, target: Target) -> Front {
        match self.x.other_in_front() {
            Some(window) if window != target => Front::Other,
            Some(_) if self.x.is_no_key_held().is_ok_and(|is_free| is_free) => Front::Target,
            _ => Front::Neither,
        }
    }

    pub fn press(&self) -> bool {
        self.x.press().is_ok()
    }
}
