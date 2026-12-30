//! Whether the person at the computer is the one it belongs to: Touch ID, Windows Hello, or what the system takes in their place (the
//! password of the Mac, the PIN of Windows). The system asks and looks. Neither the page nor this program gets a finger, a face or a
//! password, only the answer.
use serde::{Deserialize, Serialize};
use tao::window::Window;

use crate::names::Reason;

#[derive(Deserialize)]
pub struct Verify {
    pub reason: Reason,
}

/// The same words as `VERDICTS` in `src/page/given.ts`. Whatever is not clear is never `Verified`.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(
    target_os = "linux",
    expect(dead_code, reason = "there it is always the last one")
)]
pub enum Verdict {
    Verified,
    /// The person did not want to, or was not known.
    Refused,
    /// This computer cannot ask, or nothing is set up.
    Unavailable,
}

/// Linux has no such question for every app: polkit wants a file that only an administrator puts in, and fprintd knows only fingers.
#[cfg(target_os = "linux")]
mod asks {
    use super::{Reason, Verdict, Window};

    pub fn can() -> bool {
        false
    }
    pub fn verify(_: &Window, _: &Reason, then: impl FnOnce(Verdict) + Send + 'static) {
        then(Verdict::Unavailable);
    }
}

#[cfg(target_os = "macos")]
mod asks {
    use std::cell::Cell;

    use block2::RcBlock;
    use objc2::runtime::Bool;
    use objc2_foundation::{NSError, NSString};
    use objc2_local_authentication::{LAContext, LAError, LAPolicy};

    use super::{Reason, Verdict, Window};

    /// A finger or an Apple Watch, and the password of the Mac where there is none of them.
    const POLICY: LAPolicy = LAPolicy::DeviceOwnerAuthentication;

    /// Whether the code is of a person who did not want to, or was not known.
    pub fn is_refused(code: isize) -> bool {
        matches!(
            LAError(code),
            LAError::AuthenticationFailed
                | LAError::UserCancel
                | LAError::UserFallback
                | LAError::SystemCancel
                | LAError::AppCancel
                | LAError::BiometryLockout
        )
    }
    fn why(error: &NSError) -> Verdict {
        if is_refused(error.code()) {
            Verdict::Refused
        } else {
            Verdict::Unavailable
        }
    }
    pub fn can() -> bool {
        // SAFETY: a new context, and one of the policies that the system has.
        unsafe { LAContext::new().canEvaluatePolicy_error(POLICY) }.is_ok()
    }
    pub fn verify(_: &Window, reason: &Reason, then: impl FnOnce(Verdict) + Send + 'static) {
        // SAFETY: `new` takes nothing. Another context each time: one that was verified would not ask again.
        let context = unsafe { LAContext::new() };
        let held = context.clone();
        let then = Cell::new(Some(then));
        let block = RcBlock::new(move |is_verified: Bool, error: *mut NSError| {
            // Without the context the system would take the question back
            let _ = &held;
            let verdict = if is_verified.as_bool() {
                Verdict::Verified
            } else {
                // SAFETY: the system gives an error or nothing, for as long as this runs.
                unsafe { error.as_ref() }.map_or(Verdict::Refused, why)
            };
            if let Some(then) = then.take() {
                then(verdict);
            }
        });
        let reason = NSString::from_str(reason.as_ref());
        // SAFETY: the reason is not empty (`Reason`), and the block may run on any thread, as all that it has is `Send`.
        unsafe { context.evaluatePolicy_localizedReason_reply(POLICY, &reason, &block) };
    }
}

#[cfg(windows)]
mod asks {
    use tao::platform::windows::WindowExtWindows;
    use windows::Security::Credentials::UI::{
        UserConsentVerificationResult as Said, UserConsentVerifier,
        UserConsentVerifierAvailability as Availability,
    };
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::WinRT::IUserConsentVerifierInterop;
    use windows::core::{HSTRING, Result, factory};
    use windows_future::IAsyncOperation;

    use super::{Reason, Verdict, Window};

    pub fn can() -> bool {
        let said = UserConsentVerifier::CheckAvailabilityAsync().and_then(|later| later.join());
        said.is_ok_and(|said| said == Availability::Available)
    }
    /// In front of the window. An older Windows 10 can only ask without knowing it.
    fn ask(window: &Window, reason: &HSTRING) -> Result<IAsyncOperation<Said>> {
        match factory::<UserConsentVerifier, IUserConsentVerifierInterop>() {
            Ok(interop) => {
                let window = HWND(window.hwnd() as *mut std::ffi::c_void);
                // SAFETY: it is the handle of a window that is there, as it is one of ours.
                unsafe { interop.RequestVerificationForWindowAsync(window, reason) }
            }
            Err(_) => UserConsentVerifier::RequestVerificationAsync(reason),
        }
    }
    pub fn verify(window: &Window, reason: &Reason, then: impl FnOnce(Verdict) + Send + 'static) {
        let asked = ask(window, &HSTRING::from(reason.as_ref()));
        // The person may take their time, and the windows go on
        std::thread::spawn(move || {
            then(match asked.and_then(|later| later.join()) {
                Ok(Said::Verified) => Verdict::Verified,
                Ok(Said::Canceled | Said::RetriesExhausted) => Verdict::Refused,
                _ => Verdict::Unavailable,
            });
        });
    }
}

#[cfg(target_os = "macos")]
pub use asks::is_refused;
pub use asks::{can, verify};
