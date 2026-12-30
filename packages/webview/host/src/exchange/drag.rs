//! Files that are dragged into a window on Linux. `WebKitGTK` tells the page of them, and leaves out the files themselves
//! (<https://bugs.webkit.org/show_bug.cgi?id=271957>). It does give them to a field for files, so the page puts one under the mouse
//! (`src/page/drop.ts`). Only here is it known that what comes are files.
use gtk::prelude::*;
use webkit2gtk::WebViewExt;
use wry::{WebView, WebViewExtUnix};

/// Tells the page before the web view does, which asks for the same and only then begins.
pub fn tell(view: &WebView) {
    view.webview()
        .connect_drag_data_received(|view, context, _, _, data, _, _| {
            // What the page itself lets the person drag cannot name a file of the computer
            let is_own = context.drag_get_source_widget().is_some();
            if !is_own && data.uris().iter().any(|uri| uri.starts_with("file:")) {
                view.evaluate_javascript(
                    "okeruDrag()",
                    None,
                    None,
                    None::<&gtk::gio::Cancellable>,
                    |_| {},
                );
            }
        });
}
