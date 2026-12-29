//! `SharedArrayBuffer`, which WebAssembly needs to run in several threads. The web views hide it from a page that could share its memory with
//! other sites, and each has another way to be told that this one does not.
use crate::allowed::What;
use crate::asked::Answer;

/// `WebKit` does not look at the headers below for an address of an app (`WebKitGTK` 2.52 and macOS 15). Its `JavaScript` engine reads
/// this from its environment: that of the program on Linux, and on a Mac what `launchd` hands on to the helpers of the program.
#[cfg(not(windows))]
pub fn allow(what: &[What]) {
    if !what.contains(&What::Threads) {
        return;
    }
    let name = if cfg!(target_os = "macos") {
        "__XPC_JSC_useSharedArrayBuffer"
    } else {
        "JSC_useSharedArrayBuffer"
    };
    // SAFETY: the program has only just begun, and has no other thread that could read the environment.
    unsafe { std::env::set_var(name, "1") };
}
/// The web view of Windows reads the headers.
#[cfg(windows)]
pub fn allow(_: &[What]) {}

/// As a web server would say it. What comes from other sites, such as pictures, still comes, but without cookies.
#[cfg(windows)]
pub fn mark(answer: &mut Answer) {
    use wry::http::HeaderValue;
    for (name, value) in [
        ("cross-origin-opener-policy", "same-origin"),
        ("cross-origin-embedder-policy", "credentialless"),
    ] {
        answer
            .headers_mut()
            .insert(name, HeaderValue::from_static(value));
    }
}
#[cfg(not(windows))]
pub fn mark(_: &mut Answer) {}
