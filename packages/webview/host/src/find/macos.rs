//! The bar that the system has for every app. It asks the web view, which knows how to answer, and is put here above the page.
use super::Find;
use objc2::ffi::class_addMethod;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool, Imp, NSObject, NSObjectProtocol, ProtocolObject, Sel};
use objc2::{DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send, sel};
use objc2_app_kit::{
    NSAutoresizingMaskOptions, NSTextFinder, NSTextFinderAction, NSTextFinderBarContainer, NSView,
};
use objc2_foundation::{NSPoint, NSRect, NSSize};
use std::cell::{Cell, RefCell};
use wry::{WebView, WebViewExtMacOS};

struct Inside {
    web: Retained<NSView>,
    bar: RefCell<Option<Retained<NSView>>>,
    is_shown: Cell<bool>,
    /// Below the page, for above it the page paints the title bar.
    is_below: bool,
}
define_class!(
    // SAFETY: `NSObject` asks nothing of what is made of it, and there is no `Drop`.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = Inside]
    struct Place;

    unsafe impl NSObjectProtocol for Place {}

    unsafe impl NSTextFinderBarContainer for Place {
        #[unsafe(method_id(findBarView))]
        fn bar(&self) -> Option<Retained<NSView>> {
            self.ivars().bar.borrow().clone()
        }
        #[unsafe(method(setFindBarView:))]
        fn set_bar(&self, bar: Option<&NSView>) {
            let before = self.ivars().bar.replace(bar.map(objc2::Message::retain));
            if let Some(before) = before {
                before.removeFromSuperview();
            }
            self.lay();
        }
        #[unsafe(method(isFindBarVisible))]
        fn is_shown(&self) -> bool {
            self.ivars().is_shown.get()
        }
        #[unsafe(method(setFindBarVisible:))]
        fn show(&self, is_shown: bool) {
            let was_shown = self.ivars().is_shown.replace(is_shown);
            self.lay();
            let web = &self.ivars().web;
            if was_shown
                && !is_shown
                && let Some(window) = web.window()
            {
                window.makeFirstResponder(Some(web));
            }
        }
        #[unsafe(method(findBarViewDidChangeHeight))]
        fn has_other_height(&self) {
            self.lay();
        }
    }
);
impl Place {
    fn new(inside: Inside, first: MainThreadMarker) -> Retained<Self> {
        let place = Self::alloc(first).set_ivars(inside);
        // SAFETY: it is how every `NSObject` begins.
        unsafe { msg_send![super(place), init] }
    }
    /// The bar and the page share what there is. Both are as wide as the window, and the page gets what its height changes by.
    fn lay(&self) {
        let Inside {
            web,
            bar,
            is_shown,
            is_below,
        } = self.ivars();
        // SAFETY: the view that it lies in is there for as long as the window.
        let Some(around) = (unsafe { web.superview() }) else {
            return;
        };
        let all = around.bounds().size;
        let bar = bar.borrow();
        let mut high = 0.0;
        if let Some(bar) = &*bar {
            if is_shown.get() {
                high = bar.frame().size.height;
                let from = if *is_below { 0.0 } else { all.height - high };
                bar.setFrame(NSRect::new(
                    NSPoint::new(0.0, from),
                    NSSize::new(all.width, high),
                ));
                bar.setAutoresizingMask(
                    NSAutoresizingMaskOptions::ViewWidthSizable
                        | if *is_below {
                            NSAutoresizingMaskOptions::ViewMaxYMargin
                        } else {
                            NSAutoresizingMaskOptions::ViewMinYMargin
                        },
                );
                around.addSubview(bar);
            } else {
                bar.removeFromSuperview();
            }
        }
        let from = if *is_below { high } else { 0.0 };
        web.setFrame(NSRect::new(
            NSPoint::new(0.0, from),
            NSSize::new(all.width, all.height - high),
        ));
    }
}

/// Without an answer the bar has a field to replace what is found. That is of no use in a page that nobody writes in, and an app that is an
/// editor has its own. In the class of the web view: it is so for every window of the app.
fn is_only_read(web: &NSView) {
    extern "C-unwind" fn no(_: &AnyObject, _: Sel) -> Bool {
        Bool::NO
    }
    type Answer = extern "C-unwind" fn(&AnyObject, Sel) -> Bool;
    let class: *const _ = AnyObject::class(web);
    // SAFETY: the function takes and gives what the system expects of this method (`NSTextFinderClient`), and the class stays for as long
    // as the app. The second time it is there already, and nothing happens.
    unsafe {
        let no = std::mem::transmute::<Answer, Imp>(no);
        class_addMethod(class.cast_mut(), sel!(isEditable), no, c"B@:".as_ptr());
    }
}

pub struct Finder {
    finder: Retained<NSTextFinder>,
    /// The other one does not keep it.
    _place: Retained<Place>,
}
impl Finder {
    pub fn new(view: &WebView, is_below: bool, _: &str) -> Option<Self> {
        let first = MainThreadMarker::new()?;
        let web = view.webview();
        let web: &NSView = &web;
        let place = Place::new(
            Inside {
                web: objc2::Message::retain(web),
                bar: RefCell::default(),
                is_shown: Cell::new(false),
                is_below,
            },
            first,
        );
        is_only_read(web);
        let finder = NSTextFinder::new();
        // SAFETY: a `WKWebView` answers what a finder asks since macOS 10.13 (`WKTextFinderClient` in WebKit, and its MiniBrowser does the
        // same), and `Drop` takes both away before they go.
        unsafe {
            let () = msg_send![&finder, setClient: web];
            finder.setFindBarContainer(Some(ProtocolObject::from_ref(&*place)));
        }
        finder.setIncrementalSearchingEnabled(true);
        finder.setIncrementalSearchingShouldDimContentView(false);
        Some(Self {
            finder,
            _place: place,
        })
    }
    pub fn go(&self, _: &WebView, find: Find) {
        self.finder.performAction(match find {
            Find::Open => NSTextFinderAction::ShowFindInterface,
            Find::Next => NSTextFinderAction::NextMatch,
            Find::Previous => NSTextFinderAction::PreviousMatch,
        });
    }
}
impl Drop for Finder {
    fn drop(&mut self) {
        // SAFETY: nothing is a place and a client, too.
        unsafe {
            self.finder.setFindBarContainer(None);
            self.finder.setClient(None);
        }
    }
}
