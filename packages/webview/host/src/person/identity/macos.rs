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
