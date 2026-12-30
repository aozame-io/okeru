use std::ptr;

use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{class, msg_send};
use objc2_foundation::{NSPoint, NSRect, NSSize, NSUserDefaults, ns_string};
use tao::dpi::{LogicalPosition, PhysicalPosition};
use tao::monitor::MonitorHandle;
use tao::platform::macos::WindowExtMacOS as _;
use tao::window::Window;
use wry::{WebView, WebViewExtMacOS as _};

use super::Height;

/// What the person has chosen in the settings of the system.
pub fn on_two_clicks() -> Option<String> {
    let defaults = NSUserDefaults::standardUserDefaults();
    let chosen = defaults.stringForKey(ns_string!("AppleActionOnDoubleClick"));
    chosen.map(|chosen| chosen.to_string())
}

/// Where the inside of a window begins that has its corner at `at`: below the bar that the system paints.
pub fn below(
    at: PhysicalPosition<i32>,
    mut screens: impl Iterator<Item = MonitorHandle>,
) -> PhysicalPosition<i32> {
    const TITLED: usize = 1;
    let inside = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(100.0, 100.0));
    // SAFETY: it only counts. It takes a rectangle and what the window has around it, and gives a rectangle.
    let whole: NSRect =
        unsafe { msg_send![class!(NSWindow), frameRectForContentRect: inside, styleMask: TITLED] };
    let bar = whole.size.height - inside.size.height;
    let screen = screens.find(|screen| {
        let from = screen.position();
        let to = screen.size().cast::<i32>();
        (from.x..from.x + to.width).contains(&at.x) && (from.y..from.y + to.height).contains(&at.y)
    });
    let scale = screen.map_or(1.0, |screen| screen.scale_factor());
    let down = LogicalPosition::new(0.0, bar).to_physical::<i32>(scale);
    PhysicalPosition::new(at.x, at.y + down.y)
}

fn native(window: &Window) -> *mut AnyObject {
    window.ns_window().cast()
}

/// The one to close, to minimize and to fill the screen.
fn lights(window: &Window) -> Option<[Retained<AnyObject>; 3]> {
    let of = |which: usize| -> Option<Retained<AnyObject>> {
        // SAFETY: the window is there, as it is one of ours, and this is called on the first thread as all news are.
        unsafe { msg_send![native(window), standardWindowButton: which] }
    };
    Some([of(0)?, of(1)?, of(2)?])
}

/// Puts the three buttons in the middle of the bar. Gives how far from the left they reach.
pub fn place(window: &Window, view: &WebView, Height(height): Height) -> f64 {
    let Some(lights) = lights(window) else {
        return 0.0;
    };
    let is_none = height == 0.0;
    for light in &lights {
        // SAFETY: it is a view of the window above.
        let () = unsafe { msg_send![&**light, setHidden: is_none] };
    }
    if is_none {
        return 0.0;
    }
    // SAFETY: as above.
    let [close, next]: [NSRect; 2] =
        unsafe { [msg_send![&*lights[0], frame], msg_send![&*lights[1], frame]] };
    let around = (height - close.size.height).max(0.0) / 2.0;
    let left = around.clamp(8.0, 20.0);
    // They keep the way that they have to the lower end of what they lie in, and only that is made higher
    let _ = view.set_traffic_light_inset(LogicalPosition::new(left, around + close.origin.y));
    let from_one_to_next = next.origin.x - close.origin.x;
    left + 2.0 * from_one_to_next + close.size.width + left
}

/// `tao` needs the event of the mouse for it, which is over by the time that the page has asked. So this makes another one.
pub fn drag(window: &Window) {
    let window = native(window);
    // SAFETY: the window is there, as it is one of ours, and all of it takes and gives what is written here.
    unsafe {
        let held: usize = msg_send![class!(NSEvent), pressedMouseButtons];
        if held & 1 == 0 {
            return;
        }
        let at: NSPoint = msg_send![window, mouseLocationOutsideOfEventStream];
        let number: isize = msg_send![window, windowNumber];
        let process: Retained<AnyObject> = msg_send![class!(NSProcessInfo), processInfo];
        let now: f64 = msg_send![&*process, systemUptime];
        let event: Option<Retained<AnyObject>> = msg_send![
            class!(NSEvent),
            mouseEventWithType: 1_usize,
            location: at,
            modifierFlags: 0_usize,
            timestamp: now,
            windowNumber: number,
            context: ptr::null_mut::<AnyObject>(),
            eventNumber: 0_isize,
            clickCount: 1_isize,
            pressure: 1_f32
        ];
        if let Some(event) = event {
            let () = msg_send![window, performWindowDragWithEvent: &*event];
        }
    }
}
