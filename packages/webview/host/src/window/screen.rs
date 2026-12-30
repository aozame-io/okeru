//! The screen, for an app that has not said that it uses it. The permission handler of wry is not asked for it on a Mac and on Windows,
//! and the page could offer the person to share it.
#[cfg(unix)]
use std::mem;

use wry::WebView;

/// What the page asks for is refused, and the person is not asked. In the class of the delegate: it is so for every window of the app.
#[cfg(target_os = "macos")]
pub fn refuse(view: &WebView) {
    use block2::DynBlock;
    use objc2::ffi::class_addMethod;
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, Bool, Imp, Sel};
    use objc2::{msg_send, sel};
    use wry::WebViewExtMacOS as _;

    /// `WKDisplayCapturePermissionDecisionDeny`
    const DENY: isize = 0;
    extern "C-unwind" fn deny(
        _: &AnyObject,
        _: Sel,
        _: *mut AnyObject,
        _: *mut AnyObject,
        _: *mut AnyObject,
        _: Bool,
        then: &DynBlock<dyn Fn(isize)>,
    ) {
        then.call((DENY,));
    }
    type Deny = extern "C-unwind" fn(
        &AnyObject,
        Sel,
        *mut AnyObject,
        *mut AnyObject,
        *mut AnyObject,
        Bool,
        &DynBlock<dyn Fn(isize)>,
    );

    let web = view.webview();
    // SAFETY: a `WKWebView` has it, and it is an object or nothing.
    let delegate: Option<Retained<AnyObject>> = unsafe { msg_send![&*web, UIDelegate] };
    let Some(delegate) = delegate else {
        return;
    };
    // Not in the documentation of Apple, but in WebKit (WKUIDelegatePrivate.h). A web view that does not know it goes on as without it
    let name = sel!(_webView:requestDisplayCapturePermissionForOrigin:initiatedByFrame:withSystemAudio:decisionHandler:);
    let class: *const _ = delegate.class();
    // SAFETY: the function takes what WebKit gives to this method, as the types say, and the class stays for as long as the app.
    // For the second window it is there already, and nothing happens.
    unsafe {
        let deny = mem::transmute::<Deny, Imp>(deny);
        class_addMethod(class.cast_mut(), name, deny, c"v@:@@@B@?".as_ptr());
    }
}

/// An old runtime does not tell of it. There the person is asked, and can say no.
#[cfg(windows)]
pub fn refuse(view: &WebView) {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_27;
    use webview2_com::ScreenCaptureStartingEventHandler;
    use windows_core::Interface as _;
    use wry::WebViewExtWindows as _;
    let Ok(web) = view.webview().cast::<ICoreWebView2_27>() else {
        return;
    };
    let handler = ScreenCaptureStartingEventHandler::create(Box::new(|_, asked| {
        // SAFETY: it is what the web view has just given.
        asked.map_or(Ok(()), |asked| unsafe { asked.SetCancel(true) })
    }));
    let mut token = 0;
    // SAFETY: the web view keeps the handler, and `token` is only written to now.
    let told = unsafe { web.add_ScreenCaptureStarting(&handler, &raw mut token) };
    if let Err(error) = told {
        eprintln!("okeru-webview: {error}");
    }
}
