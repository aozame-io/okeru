//! What is shown. All of it is called on the first thread.
use std::time::{Duration, Instant};

use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{MainThreadMarker, MainThreadOnly, msg_send};
use objc2_app_kit::{
    NSApplication, NSBackingStoreType, NSBox, NSBoxType, NSColor, NSFloatingWindowLevel, NSFont,
    NSImageView, NSRunningApplication, NSScreen, NSTextField, NSTitlePosition, NSView, NSWindow,
    NSWindowCollectionBehavior, NSWindowStyleMask, NSWorkspace,
};
use objc2_foundation::{NSArray, NSDictionary, NSPoint, NSRect, NSSize, NSString, ns_string};
use tao::event_loop::EventLoopProxy;

use super::{Look, Place, steps};
use crate::names::{AppName, Color};
use crate::person::settings;
use crate::window::News;

#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    /// Where windows are, which any app may know. What is in them and what they are called is not told.
    fn CGWindowListCopyWindowInfo(which: u32, of: u32) -> *mut Windows;
}
type Windows = NSArray<NSDictionary<NSString, AnyObject>>;
/// `kCGWindowListOptionOnScreenOnly` and `kCGWindowListExcludeDesktopElements`.
const ON_SCREEN: u32 = 1 | 16;

const SETTINGS: &str = "com.apple.systempreferences";
/// The window may be moved, and this goes with it.
const BETWEEN: Duration = Duration::from_millis(33);
/// So long the settings may be away before the person is taken to have given up.
const GONE: Duration = Duration::from_secs(120);
/// Between the settings and the frame, and how thick that is.
const GAP: f64 = 3.0;
const THICK: f64 = 4.0;
const WIDTH: f64 = 280.0;
const INSIDE: f64 = 16.0;
const ICON: f64 = 32.0;
const RED: (f64, f64, f64) = (217.0 / 255.0, 45.0 / 255.0, 32.0 / 255.0);

pub struct Begun<'a> {
    pub name: &'a AppName,
    pub language: &'a str,
    pub look: Look,
}
pub struct Guide {
    /// Clear, and as large as what it shows. Clicks go through all of it.
    window: Retained<NSWindow>,
    frame: Retained<NSBox>,
    text: Retained<NSBox>,
    /// Of the text.
    size: (f64, f64),
    /// The window of the settings, by the number that the system has for it.
    settings: Option<(isize, Place)>,
    seen: Instant,
    thread: MainThreadMarker,
}

impl Guide {
    /// Nothing for a version whose steps are not known. It is seen only once the settings are there.
    pub fn new(begun: &Begun<'_>) -> Option<Self> {
        let thread = MainThreadMarker::new()?;
        let steps = steps(settings::darwin(), begun.language, begun.name.as_ref())?;
        let dots = begun.look.color.as_ref().map_or(RED, dots);
        let color = NSColor::colorWithSRGBRed_green_blue_alpha(dots.0, dots.1, dots.2, 1.0);
        let ink = if is_light(dots) {
            NSColor::blackColor()
        } else {
            NSColor::whiteColor()
        };
        // SAFETY: the style and the store are those of a window without anything around it.
        let window = unsafe {
            NSWindow::initWithContentRect_styleMask_backing_defer(
                NSWindow::alloc(thread),
                rect(0.0, 0.0, 1.0, 1.0),
                NSWindowStyleMask::Borderless,
                NSBackingStoreType::Buffered,
                false,
            )
        };
        // SAFETY: what is kept here is given back here, and not by the window.
        unsafe { window.setReleasedWhenClosed(false) };
        window.setOpaque(false);
        window.setBackgroundColor(Some(&NSColor::clearColor()));
        window.setHasShadow(false);
        window.setIgnoresMouseEvents(true);
        window.setLevel(NSFloatingWindowLevel);
        window.setCollectionBehavior(
            NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::IgnoresCycle
                | NSWindowCollectionBehavior::FullScreenAuxiliary,
        );
        let frame = plain_box(thread);
        frame.setBorderColor(&color);
        frame.setBorderWidth(THICK);
        // The windows of macOS 26 are rounder
        let is_round = settings::darwin().0 >= 25;
        frame.setCornerRadius(if is_round { 32.0 } else { 16.0 });
        let text = plain_box(thread);
        text.setFillColor(&color);
        text.setBorderWidth(0.0);
        text.setCornerRadius(14.0);
        let height = fill(&text, begun, &steps, &ink, thread);
        let all = window.contentView()?;
        all.addSubview(&frame);
        all.addSubview(&text);
        Some(Self {
            window,
            frame,
            text,
            size: (WIDTH, height),
            settings: None,
            seen: Instant::now(),
            thread,
        })
    }
    /// Goes to where the settings are now. `false` once they are gone.
    pub fn follow(&mut self) -> bool {
        let Some(found) = find(self.settings.map(|(number, _)| number)) else {
            self.window.orderOut(None);
            self.settings = None;
            return self.seen.elapsed() < GONE;
        };
        self.seen = Instant::now();
        if self.settings == Some(found) {
            return true;
        }
        self.settings = Some(found);
        self.stand(framed(found.1));
        true
    }
    fn stand(&self, frame: Place) {
        let screens = NSScreen::screens(self.thread);
        // The first one has the menus, and all is counted from its corner: here from the top, and there from the bottom
        let Some(top) = screens.iter().next().map(|first| first.frame().size.height) else {
            return;
        };
        let rooms: Vec<Place> = screens
            .iter()
            .map(|screen| {
                let NSRect { origin, size } = screen.visibleFrame();
                Place {
                    x: origin.x,
                    y: top - origin.y - size.height,
                    width: size.width,
                    height: size.height,
                }
            })
            .collect();
        let text = frame.beside(self.size, &rooms);
        let all = [Some(frame), text];
        let edge = |of: fn(Place) -> f64, better: fn(f64, f64) -> f64| {
            all.iter().flatten().map(|place| of(*place)).reduce(better)
        };
        let (Some(left), Some(up), Some(right), Some(down)) = (
            edge(|place| place.x, f64::min),
            edge(|place| place.y, f64::min),
            edge(|place| place.x + place.width, f64::max),
            edge(|place| place.y + place.height, f64::max),
        ) else {
            return;
        };
        self.window
            .setFrame_display(rect(left, top - down, right - left, down - up), false);
        let within = |place: Place| {
            rect(
                place.x - left,
                down - place.y - place.height,
                place.width,
                place.height,
            )
        };
        self.frame.setFrame(within(frame));
        self.text.setHidden(text.is_none());
        if let Some(text) = text {
            self.text.setFrame(within(text));
        }
        self.window.orderFrontRegardless();
    }
}
impl Drop for Guide {
    fn drop(&mut self) {
        self.window.orderOut(None);
        self.window.close();
    }
}

fn framed(settings: Place) -> Place {
    let more = GAP + THICK;
    Place {
        x: settings.x - more,
        y: settings.y - more,
        width: 2.0_f64.mul_add(more, settings.width),
        height: 2.0_f64.mul_add(more, settings.height),
    }
}

/// Looks again a little later.
pub fn later(news: &EventLoopProxy<News>) {
    let news = news.clone();
    std::thread::spawn(move || {
        std::thread::sleep(BETWEEN);
        let _ = news.send_event(News::Guide);
    });
}

fn rect(x: f64, y: f64, width: f64, height: f64) -> NSRect {
    NSRect::new(NSPoint::new(x, y), NSSize::new(width, height))
}
/// From `#d92d20`, which has been looked at.
fn dots(color: &Color) -> (f64, f64, f64) {
    let one = |from: usize| {
        let two = color.as_ref().get(from..from + 2).unwrap_or_default();
        f64::from(u8::from_str_radix(two, 16).unwrap_or(0)) / 255.0
    };
    (one(1), one(3), one(5))
}
/// Whether black is easier to read on it than white is.
fn is_light((red, green, blue): (f64, f64, f64)) -> bool {
    let bright = |part: f64| part.powf(2.2);
    0.2126 * bright(red) + 0.7152 * bright(green) + 0.0722 * bright(blue) > 0.18
}
fn plain_box(thread: MainThreadMarker) -> Retained<NSBox> {
    let one = NSBox::new(thread);
    one.setBoxType(NSBoxType::Custom);
    one.setTitlePosition(NSTitlePosition::NoTitle);
    one.setContentViewMargins(NSSize::new(0.0, 0.0));
    one.setFillColor(&NSColor::clearColor());
    one
}
/// The icon and the name of the app, so that nobody takes it for a part of the settings, and what it says. Gives how high it is.
fn fill(
    text: &NSBox,
    begun: &Begun<'_>,
    steps: &str,
    ink: &NSColor,
    thread: MainThreadMarker,
) -> f64 {
    let wide = 2.0_f64.mul_add(-INSIDE, WIDTH);
    let line = |words: &str, font: &NSFont, wide: f64| {
        let line = NSTextField::wrappingLabelWithString(&NSString::from_str(words), thread);
        line.setFont(Some(font));
        line.setTextColor(Some(ink));
        line.setSelectable(false);
        let height = line.sizeThatFits(NSSize::new(wide, 10_000.0)).height.ceil();
        (line, wide, height)
    };
    let name = line(
        begun.name.as_ref(),
        &NSFont::boldSystemFontOfSize(14.0),
        wide - ICON - 10.0,
    );
    let font = NSFont::systemFontOfSize(13.0);
    let reason = begun.look.text.as_ref().map(AsRef::as_ref);
    let lines = reason
        .filter(|reason| !reason.is_empty())
        .into_iter()
        .chain([steps])
        .map(|words| line(words, &font, wide));
    let lines: Vec<_> = lines.collect();
    let head = name.2.max(ICON);
    let height = lines
        .iter()
        .fold(2.0_f64.mul_add(INSIDE, head), |all, line| {
            all + 10.0 + line.2
        });
    let all = NSView::initWithFrame(NSView::alloc(thread), rect(0.0, 0.0, WIDTH, height));
    let icon = NSApplication::sharedApplication(thread).applicationIconImage();
    if let Some(icon) = icon {
        let picture = NSImageView::imageViewWithImage(&icon, thread);
        picture.setFrame(rect(INSIDE, height - INSIDE - ICON, ICON, ICON));
        all.addSubview(&picture);
    }
    let (label, wide, high) = name;
    let middle = f64::midpoint(head, high);
    label.setFrame(rect(
        INSIDE + ICON + 10.0,
        height - INSIDE - middle,
        wide,
        high,
    ));
    all.addSubview(&label);
    let mut down = INSIDE + head;
    for (label, wide, high) in lines {
        down += 10.0 + high;
        label.setFrame(rect(INSIDE, height - down, wide, high));
        all.addSubview(&label);
    }
    text.setContentView(Some(&all));
    height
}

/// The window of the settings, if it is in front: the one from before, or the largest.
fn find(before: Option<isize>) -> Option<(isize, Place)> {
    let front = NSWorkspace::sharedWorkspace().frontmostApplication()?;
    let is_settings = |app: &NSRunningApplication| {
        app.bundleIdentifier()
            .is_some_and(|id| id.to_string() == SETTINGS)
    };
    if !is_settings(&front) {
        return None;
    }
    // SAFETY: it takes nothing, and gives a `pid_t`.
    let process: i32 = unsafe { msg_send![&front, processIdentifier] };
    // SAFETY: it gives a list to keep, or nothing.
    let windows = unsafe { Retained::from_raw(CGWindowListCopyWindowInfo(ON_SCREEN, 0)) }?;
    let mut all: Vec<(isize, Place)> = windows
        .iter()
        .filter(|window| {
            number(window, ns_string!("kCGWindowOwnerPID")) == Some(f64::from(process))
                && number(window, ns_string!("kCGWindowLayer")) == Some(0.0)
        })
        .filter_map(|window| {
            let bounds = window
                .objectForKey(ns_string!("kCGWindowBounds"))?
                .downcast::<NSDictionary>()
                .ok()?;
            // SAFETY: the system writes the names of the sides as text.
            let bounds: Retained<NSDictionary<NSString, AnyObject>> =
                unsafe { Retained::cast_unchecked(bounds) };
            let side = |name| number(&bounds, name);
            #[expect(clippy::cast_possible_truncation, reason = "a whole number")]
            let own = number(&window, ns_string!("kCGWindowNumber"))? as isize;
            Some((
                own,
                Place {
                    x: side(ns_string!("X"))?,
                    y: side(ns_string!("Y"))?,
                    width: side(ns_string!("Width"))?,
                    height: side(ns_string!("Height"))?,
                },
            ))
        })
        .collect();
    let size = |place: &Place| place.width * place.height;
    all.sort_by(|(_, one), (_, other)| size(other).total_cmp(&size(one)));
    let same = all.iter().find(|(own, _)| Some(*own) == before);
    same.or_else(|| all.first()).copied()
}
fn number(of: &NSDictionary<NSString, AnyObject>, name: &NSString) -> Option<f64> {
    let number = of.objectForKey(name)?;
    // SAFETY: the system has a number under each of these names.
    Some(unsafe { msg_send![&number, doubleValue] })
}
