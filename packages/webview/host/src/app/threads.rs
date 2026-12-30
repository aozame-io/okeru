//! `SharedArrayBuffer`, which WebAssembly needs to run in several threads. The web views hide it from a page that could share its memory
//! with other sites, and each has another way to be told that this one does not.
#[cfg(unix)]
use std::env;
#[cfg(target_os = "macos")]
use std::process::Command;

use crate::app::allowed::What;
use crate::host::answer::Answer;

/// `WebKit` does not look at the headers below for an address of an app (`WebKitGTK` 2.52 and macOS 15). Its `JavaScript` engine reads
/// this from its environment, which is that of the program.
#[cfg(target_os = "linux")]
pub fn allow(what: &[What]) {
    if what.contains(&What::Threads) {
        // SAFETY: the program has only just begun, and has no other thread that could read the environment.
        unsafe { env::set_var("JSC_useSharedArrayBuffer", "1") };
    }
}

/// `launchd` hands on what begins with `__XPC_` to the helpers of the program, where the engine is. It has to be there when the program
/// begins, for the system reads it before `main()`: so the program begins again, as the same process.
#[cfg(target_os = "macos")]
pub fn allow(what: &[What]) {
    use std::os::unix::process::CommandExt as _;
    const NAME: &str = "__XPC_JSC_useSharedArrayBuffer";
    if !what.contains(&What::Threads) || env::var_os(NAME).is_some() {
        return;
    }
    let error = match env::current_exe() {
        Ok(own) => Command::new(own)
            .args(env::args_os().skip(1))
            .env(NAME, "1")
            .exec(),
        Err(error) => error,
    };
    // It still opens, and the page has one thread
    eprintln!("okeru-webview: no memory for several threads: {error}");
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

#[cfg(unix)]
pub fn mark(_: &mut Answer) {}
