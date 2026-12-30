//! What the person opened last, where the system shows it: by the picture of the app in the Dock of a Mac, and among the recent files of a
//! Linux desktop. The system keeps the list, and lets the person clear it or have none. For Windows it is in `jump_list.rs`.
use std::path::Path;

#[cfg(not(target_os = "macos"))]
use gtk::gio::File;

/// On the first thread. The app is of use without it, so nothing is said when it fails.
#[cfg(target_os = "linux")]
pub fn add(path: &Path) {
    use gtk::prelude::*;
    if let Some(list) = gtk::RecentManager::default() {
        list.add_item(&File::for_path(path).uri());
    }
}

/// On the first thread. A Mac gives it back as if the person had opened it with the app.
#[cfg(target_os = "macos")]
pub fn add(path: &Path) {
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use objc2_foundation::NSString;
    let Some(path) = path.to_str() else {
        return;
    };
    let path = NSString::from_str(path);
    // SAFETY: the first makes an address of a text, the second gives the one list that there is, and the third puts the address into it.
    unsafe {
        let address: Retained<AnyObject> = msg_send![class!(NSURL), fileURLWithPath: &*path];
        let list: Retained<AnyObject> =
            msg_send![class!(NSDocumentController), sharedDocumentController];
        let () = msg_send![&*list, noteNewRecentDocumentURL: &*address];
    }
}
