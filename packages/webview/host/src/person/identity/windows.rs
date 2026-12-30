use std::{ffi, thread};

use tao::platform::windows::WindowExtWindows as _;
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
            let window = HWND(window.hwnd() as *mut ffi::c_void);
            // SAFETY: it is the handle of a window that is there, as it is one of ours.
            unsafe { interop.RequestVerificationForWindowAsync(window, reason) }
        }
        Err(_) => UserConsentVerifier::RequestVerificationAsync(reason),
    }
}

pub fn verify(window: &Window, reason: &Reason, then: impl FnOnce(Verdict) + Send + 'static) {
    let asked = ask(window, &HSTRING::from(reason.as_ref()));
    // The person may take their time, and the windows go on
    thread::spawn(move || {
        then(match asked.and_then(|later| later.join()) {
            Ok(Said::Verified) => Verdict::Verified,
            Ok(Said::Canceled | Said::RetriesExhausted) => Verdict::Refused,
            _ => Verdict::Unavailable,
        });
    });
}
