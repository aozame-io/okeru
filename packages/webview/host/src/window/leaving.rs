//! What leads out of the page: to the browser, or to another window. The page itself asks for that (`src/page/another.ts`), and the window
//! does it. What only the web view tells may come from a frame with a page of somebody else. That counts when the person has clicked, as
//! in a browser.
use std::rc::Rc;

#[cfg(not(target_os = "linux"))]
use wry::WebView;

use crate::window::bounds::Wanted;

/// What one web view shows, and what becomes of all else.
#[derive(Clone)]
pub struct Ways {
    shows: Rc<dyn Fn(&str) -> bool>,
    visit: Rc<dyn Fn(String, Wanted)>,
}
impl Ways {
    pub fn new(
        shows: impl Fn(&str) -> bool + 'static,
        visit: impl Fn(String, Wanted) + 'static,
    ) -> Self {
        Self {
            shows: Rc::new(shows),
            visit: Rc::new(visit),
        }
    }
    /// Also what a page writes into a frame by itself.
    fn stays(&self, address: &str) -> bool {
        is_written(address) || (self.shows)(address)
    }
    pub fn visit(&self, address: String, place: Wanted) {
        (self.visit)(address, place);
    }
    /// Whether the web view goes there. What it does not show goes elsewhere.
    #[cfg(not(target_os = "linux"))]
    pub fn goes(&self, address: String) -> bool {
        let stays = self.stays(&address);
        if !stays {
            self.visit(address, Wanted::default());
        }
        stays
    }
}
fn is_written(address: &str) -> bool {
    address == "about:blank" || address == "about:srcdoc"
}
/// What may be in a frame besides, as in any browser. Such a page has nothing of the app. The web view of Windows does not ask for a frame.
#[cfg(not(windows))]
fn is_for_frame(address: &str) -> bool {
    ["https:", "http:", "blob:", "data:"]
        .iter()
        .any(|kind| address.starts_with(kind))
}

/// Before it asks for an address, the web view does not say whether it is the page that goes there or a frame in it, but it does once the
/// answer comes. Until then the page of the app stays as it is. It tells of itself, where it has `navigation`, and so does not get that far.
#[cfg(target_os = "linux")]
pub fn guard(view: &webkit2gtk::WebView, ways: &Ways) {
    use gtk::glib::object::Cast;
    use webkit2gtk::{
        NavigationPolicyDecision, NavigationPolicyDecisionExt, PolicyDecisionExt,
        PolicyDecisionType, PolicyError, ResponsePolicyDecision, ResponsePolicyDecisionExt,
        URIRequestExt, WebViewExt, ffi,
    };
    /// The first one that was seen to have it.
    const TELLS: (u32, u32) = (2, 52);
    // SAFETY: they take nothing, and give a number.
    let version = unsafe {
        (
            ffi::webkit_get_major_version(),
            ffi::webkit_get_minor_version(),
        )
    };
    let tells = version >= TELLS;
    let on_error = ways.clone();
    let ways = ways.clone();
    view.connect_decide_policy(move |_, decision, kind| match kind {
        PolicyDecisionType::NavigationAction => {
            let asked = decision.downcast_ref::<NavigationPolicyDecision>();
            let Some(action) = asked.and_then(NavigationPolicyDecisionExt::navigation_action)
            else {
                return false;
            };
            let address = action.request().and_then(|request| request.uri());
            let address = address.unwrap_or_default();
            if ways.stays(&address) || is_for_frame(&address) {
                decision.use_();
            } else {
                decision.ignore();
                if action.is_user_gesture() || !tells {
                    ways.visit(address.into(), Wanted::default());
                }
            }
            true
        }
        PolicyDecisionType::Response => {
            let Some(answer) = decision.downcast_ref::<ResponsePolicyDecision>() else {
                return false;
            };
            let address = answer.request().and_then(|request| request.uri());
            let address = address.unwrap_or_default();
            if !answer.is_main_frame_main_resource() || ways.stays(&address) {
                return false;
            }
            // A frame can lead the page away only when the person has clicked
            decision.ignore();
            ways.visit(address.into(), Wanted::default());
            true
        }
        PolicyDecisionType::NewWindowAction | _ => false,
    });
    // It would show in place of the app that nobody has answered
    view.connect_load_failed(move |_, _, address, error| {
        if on_error.stays(address) {
            return false;
        }
        // The window has not kept it back itself, which comes here as well
        if !error.matches(PolicyError::FrameLoadInterruptedByPolicyChange) {
            on_error.visit(address.to_owned(), Wanted::default());
        }
        true
    });
}

/// wry does not say whether it is a frame, so it is asked only afterwards. In the class of the delegate: it is so for every window of the app.
#[cfg(target_os = "macos")]
pub fn guard(view: &WebView) {
    use std::sync::OnceLock;

    use block2::DynBlock;
    use objc2::ffi::method_setImplementation;
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, Imp, Sel};
    use objc2::{msg_send, sel};
    use objc2_foundation::NSString;
    use wry::WebViewExtMacOS;

    /// `WKNavigationActionPolicyAllow`
    const ALLOW: isize = 1;
    /// `WKNavigationActionPolicyCancel`
    const CANCEL: isize = 0;
    /// `WKNavigationTypeLinkActivated`
    const LINK: isize = 0;
    type Decide =
        extern "C-unwind" fn(&AnyObject, Sel, *mut AnyObject, &AnyObject, &DynBlock<dyn Fn(isize)>);
    /// That of wry.
    static FIRST: OnceLock<Decide> = OnceLock::new();

    fn is_for_a_frame(action: &AnyObject) -> bool {
        // SAFETY: a `WKNavigationAction` has it, and a `WKFrameInfo` the other. There is none for what opens a window.
        unsafe {
            let frame: Option<Retained<AnyObject>> = msg_send![action, targetFrame];
            frame.is_some_and(|frame| {
                let is_main: bool = msg_send![&*frame, isMainFrame];
                !is_main
            })
        }
    }
    /// Whether the person has clicked.
    fn is_by_person(action: &AnyObject) -> bool {
        // SAFETY: the first one is not in the documentation of Apple, but in WebKit (WKNavigationActionPrivate.h), so it is looked whether it
        // is there. They give what is written here.
        unsafe {
            let is_known: bool = msg_send![action, respondsToSelector: sel!(_isUserInitiated)];
            if is_known {
                msg_send![action, _isUserInitiated]
            } else {
                let kind: isize = msg_send![action, navigationType];
                kind == LINK
            }
        }
    }
    fn address_of(action: &AnyObject) -> Option<String> {
        // SAFETY: as above. An `NSURLRequest` may be without an address.
        let text: Option<Retained<NSString>> = unsafe {
            let request: Retained<AnyObject> = msg_send![action, request];
            let url: Option<Retained<AnyObject>> = msg_send![&*request, URL];
            url.and_then(|url| msg_send![&*url, absoluteString])
        };
        text.map(|text| text.to_string())
    }
    extern "C-unwind" fn decide(
        delegate: &AnyObject,
        name: Sel,
        web: *mut AnyObject,
        action: &AnyObject,
        then: &DynBlock<dyn Fn(isize)>,
    ) {
        let address = address_of(action).unwrap_or_default();
        if is_for_a_frame(action) && !is_written(&address) && !crate::window::is_own(&address) {
            if is_for_frame(&address) {
                return then.call((ALLOW,));
            }
            if !is_by_person(action) {
                return then.call((CANCEL,));
            }
        }
        match FIRST.get() {
            Some(first) => first(delegate, name, web, action, then),
            None => then.call((CANCEL,)),
        }
    }

    let web = view.webview();
    // SAFETY: a `WKWebView` has all of these. The preferences are those that it goes on to use.
    let delegate: Option<Retained<AnyObject>> = unsafe {
        let configuration: Retained<AnyObject> = msg_send![&*web, configuration];
        let preferences: Retained<AnyObject> = msg_send![&*configuration, preferences];
        let () = msg_send![&*preferences, setJavaScriptCanOpenWindowsAutomatically: false];
        msg_send![&*web, navigationDelegate]
    };
    let Some(delegate) = delegate else {
        return;
    };
    let name = sel!(webView:decidePolicyForNavigationAction:decisionHandler:);
    FIRST.get_or_init(|| {
        let method = delegate.class().instance_method(name);
        #[expect(
            clippy::expect_used,
            reason = "without it the page could go anywhere, so the app is not to open"
        )]
        let method = method.expect("wry has it, for it was given a navigation handler");
        // SAFETY: both functions take what WebKit gives to this method, as the types say. Only the first thread comes here.
        unsafe {
            let before =
                method_setImplementation(method, std::mem::transmute::<Decide, Imp>(decide));
            #[expect(clippy::expect_used, reason = "as above")]
            let before = before.expect("a method always has one");
            std::mem::transmute::<Imp, Decide>(before)
        }
    });
}

/// Whether each of the windows that the web view asks for is meant so, in the order in which it asks.
#[cfg(windows)]
#[derive(Clone, Default)]
pub struct Meant(std::sync::Arc<std::sync::Mutex<std::collections::VecDeque<bool>>>);
#[cfg(windows)]
impl Meant {
    fn all(&self) -> std::sync::MutexGuard<'_, std::collections::VecDeque<bool>> {
        self.0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }
    /// For the one that wry tells of now. It does so only after everybody has heard of it, so `guard` was first.
    pub fn next(&self) -> bool {
        self.all().pop_front().unwrap_or(false)
    }
}
#[cfg(windows)]
pub fn guard(view: &WebView, meant: &Meant) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2NewWindowRequestedEventArgs, ICoreWebView2NewWindowRequestedEventArgs3,
    };
    use webview2_com::{NewWindowRequestedEventHandler, take_pwstr};
    use windows_core::{BOOL, Interface, PWSTR};
    use wry::WebViewExtWindows;

    fn is_meant(asked: &ICoreWebView2NewWindowRequestedEventArgs) -> windows_core::Result<bool> {
        let mut by_person = BOOL::default();
        // SAFETY: it writes into what is there.
        unsafe { asked.IsUserInitiated(&raw mut by_person)? };
        if by_person.as_bool() {
            return Ok(true);
        }
        let asked = asked.cast::<ICoreWebView2NewWindowRequestedEventArgs3>()?;
        let mut source = PWSTR::null();
        // SAFETY: as above. The text is ours from then on, and `take_pwstr` lets go of it.
        let source = unsafe {
            asked.OriginalSourceFrameInfo()?.Source(&raw mut source)?;
            take_pwstr(source)
        };
        Ok(crate::window::is_own(&source))
    }
    crate::app::allowed::keep_notifications(view);
    let meant = meant.clone();
    let handler = NewWindowRequestedEventHandler::create(Box::new(move |_, asked| {
        let is_meant = asked.is_some_and(|asked| is_meant(&asked).unwrap_or(false));
        meant.all().push_back(is_meant);
        Ok(())
    }));
    let mut token = 0;
    // SAFETY: the web view is there, and keeps the handler.
    if let Err(error) = unsafe {
        view.webview()
            .add_NewWindowRequested(&handler, &raw mut token)
    } {
        eprintln!("okeru-webview: {error}");
    }
}
