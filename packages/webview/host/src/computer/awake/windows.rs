use std::io::{Error, Result};

use windows::Win32::Foundation::HANDLE;
use windows::Win32::System::Power::{
    PowerCreateRequest, PowerRequestDisplayRequired, PowerRequestSystemRequired, PowerSetRequest,
};
use windows::Win32::System::SystemServices::POWER_REQUEST_CONTEXT_VERSION;
use windows::Win32::System::Threading::{
    POWER_REQUEST_CONTEXT_SIMPLE_STRING, REASON_CONTEXT, REASON_CONTEXT_0,
};
use windows::core::{HSTRING, Owned, PWSTR};

use super::{AppName, Awake};
use crate::app::texts::Texts;

/// Closing it takes back what was asked with it.
pub struct Held {
    _request: Owned<HANDLE>,
}

// SAFETY: a handle of Windows is not bound to a thread
unsafe impl Send for Held {}
impl Held {
    pub fn new(what: Awake, app: &AppName, _: &Texts) -> Result<Self> {
        let app = HSTRING::from(app.as_ref());
        let why = REASON_CONTEXT {
            Version: POWER_REQUEST_CONTEXT_VERSION,
            Flags: POWER_REQUEST_CONTEXT_SIMPLE_STRING,
            Reason: REASON_CONTEXT_0 {
                SimpleReasonString: PWSTR(app.as_ptr().cast_mut()),
            },
        };
        let both = [PowerRequestSystemRequired, PowerRequestDisplayRequired];
        let wanted = match what {
            Awake::System => &both[..1],
            Awake::Screen => &both,
        };
        // SAFETY: the text lives until Windows has read it, and the handle is ours alone
        let request = unsafe {
            let request = PowerCreateRequest(&raw const why).map(|request| Owned::new(request));
            request.and_then(|request| {
                for kind in wanted {
                    PowerSetRequest(*request, *kind)?;
                }
                Ok(request)
            })
        };
        let request = request.map_err(|error| Error::other(error.message()))?;
        Ok(Self { _request: request })
    }
}
