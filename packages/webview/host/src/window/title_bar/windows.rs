//! The web view has the mouse for all of the window, and Windows asks only the window itself what is where. So there are two windows
//! before the web view that nobody sees. One lies on the button to fill the screen: when the mouse is there, Windows 11 shows the places
//! that the window can snap to. The other one lies on the upper edge, by which the window is made larger. The other edges lie outside.
use std::cell::Cell;
use std::error;
use std::ffi::c_void;

use tao::platform::windows::WindowExtWindows as _;
use tao::window::Window;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::ScreenToClient;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    ReleaseCapture, TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT, TrackMouseEvent,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CREATESTRUCTW, CreateWindowExW, DefWindowProcW, GWLP_USERDATA, GetClientRect, GetParent,
    GetWindowLongPtrW, HTMAXBUTTON, HTTOP, HTTOPLEFT, HTTOPRIGHT, HWND_TOP, RegisterClassW,
    SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_SHOWWINDOW, SendMessageW, SetWindowLongPtrW, SetWindowPos,
    WINDOW_EX_STYLE, WM_ERASEBKGND, WM_NCCREATE, WM_NCDESTROY, WM_NCHITTEST, WM_NCLBUTTONDOWN,
    WM_NCLBUTTONUP, WM_NCMOUSELEAVE, WM_NCMOUSEMOVE, WNDCLASSW, WS_CHILD, WS_CLIPSIBLINGS,
};
use windows::core;
use windows::core::w;

use super::Button;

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
    ) -> Result<Self, Box<dyn error::Error>> {
        const NAME: core::PCWSTR = w!("okeru unseen");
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
