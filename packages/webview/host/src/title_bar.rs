//! The title bar that the page paints itself (`src/page/titleBar.ts`). An app has it when its manifest asks for `window-controls-overlay`.
//! On a Mac the system leaves its three buttons over the page, and here they are put in their place. On Windows and Linux the page
//! paints them, and what it cannot do of them is done here.
use serde::Deserialize;
use tao::window::{ResizeDirection, Window, WindowBuilder};

/// How high the bar is, in the dots of the page. 0 is no bar at all, and then there are no buttons.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq)]
#[serde(from = "f64")]
pub struct Height(f64);
impl From<f64> for Height {
    fn from(height: f64) -> Self {
        Self(height.clamp(0.0, 400.0))
    }
}
/// Where the button to fill the screen is in the web view: the left, the top, the width and the height, in the dots of the screen.
#[derive(Clone, Copy, Debug, Deserialize)]
#[cfg_attr(not(windows), expect(dead_code, reason = "only Windows has to know"))]
pub struct Button(i32, i32, i32, i32);
#[derive(Clone, Copy, Debug, Deserialize)]
pub struct Bar {
    #[cfg_attr(
        not(any(target_os = "macos", test)),
        expect(dead_code, reason = "the page puts its own buttons")
    )]
    pub height: Height,
    #[cfg_attr(not(windows), expect(dead_code, reason = "only Windows has to know"))]
    pub button: Option<Button>,
}

/// What the person has taken hold of.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Hold {
    Bar,
    North,
    NorthEast,
    East,
    SouthEast,
    South,
    SouthWest,
    West,
    NorthWest,
}
impl Hold {
    /// The window goes with the mouse until the button is let go.
    pub fn drag(self, window: &Window) {
        let way = match self {
            #[cfg(target_os = "macos")]
            Self::Bar => return mac::drag(window),
            #[cfg(not(target_os = "macos"))]
            Self::Bar => {
                // An error means that the button is not held any more
                let _ = window.drag_window();
                return;
            }
            Self::North => ResizeDirection::North,
            Self::NorthEast => ResizeDirection::NorthEast,
            Self::East => ResizeDirection::East,
            Self::SouthEast => ResizeDirection::SouthEast,
            Self::South => ResizeDirection::South,
            Self::SouthWest => ResizeDirection::SouthWest,
            Self::West => ResizeDirection::West,
            Self::NorthWest => ResizeDirection::NorthWest,
        };
        let _ = window.drag_resize_window(way);
    }
}

/// Takes away what the system would paint.
pub fn without(window: WindowBuilder) -> WindowBuilder {
    #[cfg(target_os = "macos")]
    {
        use tao::platform::macos::WindowBuilderExtMacOS;
        window
            .with_titlebar_transparent(true)
            .with_title_hidden(true)
            .with_fullsize_content_view(true)
    }
    #[cfg(not(target_os = "macos"))]
    window.with_decorations(false)
}

/// The person has clicked twice on the bar, or once on the button for it.
pub fn zoom(window: &Window) {
    #[cfg(target_os = "macos")]
    match mac::on_two_clicks().as_deref() {
        Some("None") => return,
        Some("Minimize") => return window.set_minimized(true),
        _ => {}
    }
    window.set_maximized(!window.is_maximized());
}

#[cfg(target_os = "macos")]
pub mod mac {
    use super::Height;
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use objc2_foundation::{NSPoint, NSRect, NSSize, NSUserDefaults, ns_string};
    use tao::dpi::{LogicalPosition, PhysicalPosition};
    use tao::monitor::MonitorHandle;
    use tao::platform::macos::WindowExtMacOS;
    use tao::window::Window;
    use wry::{WebView, WebViewExtMacOS};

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
        let whole: NSRect = unsafe {
            msg_send![class!(NSWindow), frameRectForContentRect: inside, styleMask: TITLED]
        };
        let bar = whole.size.height - inside.size.height;
        let screen = screens.find(|screen| {
            let from = screen.position();
            let to = screen.size().cast::<i32>();
            (from.x..from.x + to.width).contains(&at.x)
                && (from.y..from.y + to.height).contains(&at.y)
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
                mouseEventWithType: 1usize,
                location: at,
                modifierFlags: 0usize,
                timestamp: now,
                windowNumber: number,
                context: std::ptr::null_mut::<AnyObject>(),
                eventNumber: 0isize,
                clickCount: 1isize,
                pressure: 1f32
            ];
            if let Some(event) = event {
                let () = msg_send![window, performWindowDragWithEvent: &*event];
            }
        }
    }
}

/// The web view has the mouse for all of the window, and Windows asks only the window itself what is where. So there are two windows
/// before the web view that nobody sees. One lies on the button to fill the screen: when the mouse is there, Windows 11 shows the places
/// that the window can snap to. The other one lies on the upper edge, by which the window is made larger. The other edges lie outside.
#[cfg(windows)]
pub mod windows {
    use super::Button;
    use std::cell::Cell;
    use std::ffi::c_void;
    use tao::platform::windows::WindowExtWindows;
    use tao::window::Window;
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::ScreenToClient;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        ReleaseCapture, TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT, TrackMouseEvent,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CREATESTRUCTW, CreateWindowExW, DefWindowProcW, GWLP_USERDATA, GetClientRect, GetParent,
        GetWindowLongPtrW, HTMAXBUTTON, HTTOP, HTTOPLEFT, HTTOPRIGHT, HWND_TOP, RegisterClassW,
        SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_SHOWWINDOW, SendMessageW, SetWindowLongPtrW,
        SetWindowPos, WINDOW_EX_STYLE, WM_ERASEBKGND, WM_NCCREATE, WM_NCDESTROY, WM_NCHITTEST,
        WM_NCLBUTTONDOWN, WM_NCLBUTTONUP, WM_NCMOUSELEAVE, WM_NCMOUSEMOVE, WNDCLASSW, WS_CHILD,
        WS_CLIPSIBLINGS,
    };
    use windows::core::w;

    /// What the page has to know, as it paints the button.
    #[derive(Clone, Copy, Debug)]
    pub enum Over {
        Comes,
        Goes,
        Clicks,
    }
    struct Unseen {
        /// On the button to fill the screen, and not on the edge.
        button: Option<Box<dyn Fn(Over)>>,
        is_over: Cell<bool>,
    }
    /// They end with the window that they lie in.
    pub struct Both {
        edge: HWND,
        button: HWND,
    }

    /// The edge is as wide as that of other windows, and a corner twice that.
    const EDGE: f64 = 4.0;

    impl Both {
        pub fn new(
            window: &Window,
            tell: impl Fn(Over) + 'static,
        ) -> Result<Self, Box<dyn std::error::Error>> {
            const NAME: windows::core::PCWSTR = w!("okeru unseen");
            let class = WNDCLASSW {
                lpfnWndProc: Some(answer),
                lpszClassName: NAME,
                ..Default::default()
            };
            // SAFETY: what is given lives longer than the call, and `answer` lets go of the box when its window ends.
            unsafe {
                // It is there already for the second window
                RegisterClassW(&raw const class);
                let make = |button: Option<Box<dyn Fn(Over)>>| {
                    let unseen = Box::new(Unseen {
                        button,
                        is_over: Cell::new(false),
                    });
                    CreateWindowExW(
                        WINDOW_EX_STYLE::default(),
                        NAME,
                        None,
                        WS_CHILD | WS_CLIPSIBLINGS,
                        0,
                        0,
                        0,
                        0,
                        Some(HWND(window.hwnd() as *mut c_void)),
                        None,
                        None,
                        Some(Box::into_raw(unseen).cast_const().cast()),
                    )
                };
                Ok(Self {
                    edge: make(None)?,
                    button: make(Some(Box::new(tell)))?,
                })
            }
        }
        /// Puts them before the web view again, for the page has another size now.
        pub fn place(&self, window: &Window, button: Option<Button>) {
            let is_whole = window.is_maximized() || window.fullscreen().is_some();
            let put = |which: HWND, at: Option<Button>| {
                let Button(x, y, width, height) = at.unwrap_or(Button(0, 0, 0, 0));
                let shows = if at.is_some() {
                    SWP_SHOWWINDOW
                } else {
                    SWP_HIDEWINDOW
                };
                // SAFETY: both windows are there for as long as the one that they lie in. An error leaves them where they were.
                let _ = unsafe {
                    SetWindowPos(
                        which,
                        Some(HWND_TOP),
                        x,
                        y,
                        width,
                        height,
                        SWP_NOACTIVATE | shows,
                    )
                };
            };
            put(self.button, button);
            #[expect(clippy::cast_possible_truncation, reason = "it is a small number")]
            let edge = (EDGE * window.scale_factor()).round() as i32;
            let width = i32::try_from(window.inner_size().width).unwrap_or(i32::MAX);
            put(self.edge, (!is_whole).then_some(Button(0, 0, width, edge)));
        }
    }

    fn at_edge(own: HWND, at: LPARAM) -> u32 {
        #[expect(
            clippy::cast_possible_truncation,
            reason = "both are 16 bits of it, and may lie before the first screen"
        )]
        let mut point = POINT {
            x: i32::from(at.0 as i16),
            y: i32::from((at.0 >> 16) as i16),
        };
        let mut all = RECT::default();
        // SAFETY: both are written to, and live here. Without an answer it is the edge itself.
        unsafe {
            let _ = ScreenToClient(own, &raw mut point);
            let _ = GetClientRect(own, &raw mut all);
        }
        let corner = all.bottom * 2;
        if point.x < corner {
            HTTOPLEFT
        } else if point.x >= all.right - corner {
            HTTOPRIGHT
        } else {
            HTTOP
        }
    }
    fn result(what: u32) -> LRESULT {
        LRESULT(isize::try_from(what).unwrap_or_default())
    }

    unsafe extern "system" fn answer(own: HWND, what: u32, one: WPARAM, two: LPARAM) -> LRESULT {
        // SAFETY: Windows calls this for the windows made above and nobody else. The box is given with the first message, and nobody
        // reads it after the last one, with which it goes.
        unsafe {
            if what == WM_NCCREATE {
                let made = two.0 as *const CREATESTRUCTW;
                SetWindowLongPtrW(own, GWLP_USERDATA, (*made).lpCreateParams as isize);
                return DefWindowProcW(own, what, one, two);
            }
            let kept = GetWindowLongPtrW(own, GWLP_USERDATA) as *mut Unseen;
            let Some(unseen) = kept.as_ref() else {
                return DefWindowProcW(own, what, one, two);
            };
            match (what, &unseen.button) {
                (WM_NCHITTEST, Some(_)) => return result(HTMAXBUTTON),
                (WM_NCHITTEST, None) => return result(at_edge(own, two)),
                (WM_ERASEBKGND, _) => return LRESULT(1),
                (WM_NCMOUSEMOVE, Some(tell)) if !unseen.is_over.replace(true) => {
                    tell(Over::Comes);
                    let mut leaves = TRACKMOUSEEVENT {
                        cbSize: size_of::<TRACKMOUSEEVENT>().try_into().unwrap_or_default(),
                        dwFlags: TME_LEAVE | TME_NONCLIENT,
                        hwndTrack: own,
                        dwHoverTime: 0,
                    };
                    let _ = TrackMouseEvent(&raw mut leaves);
                }
                (WM_NCMOUSELEAVE, Some(tell)) => {
                    unseen.is_over.set(false);
                    tell(Over::Goes);
                }
                (WM_NCLBUTTONDOWN, Some(_)) => return LRESULT(0),
                (WM_NCLBUTTONUP, Some(tell)) => {
                    tell(Over::Clicks);
                    return LRESULT(0);
                }
                // The window itself makes itself larger, and not this one
                (WM_NCLBUTTONDOWN, None) => {
                    if let Ok(window) = GetParent(own) {
                        let _ = ReleaseCapture();
                        SendMessageW(window, what, Some(one), Some(two));
                    }
                    return LRESULT(0);
                }
                (WM_NCDESTROY, _) => {
                    SetWindowLongPtrW(own, GWLP_USERDATA, 0);
                    drop(Box::from_raw(kept));
                }
                _ => {}
            }
            DefWindowProcW(own, what, one, two)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_bar_is_never_higher_than_a_window() {
        let bar: Bar =
            serde_json::from_str(r#"{ "height": 1e300, "button": [1, 2, 3, 4] }"#).unwrap();
        assert_eq!(bar.height, Height(400.0));
        assert!(serde_json::from_str::<Hold>(r#""middle""#).is_err());
    }
}
