//! The first thing that a server answers.
use std::ffi::c_void;
use std::ptr;

#[cfg_attr(
    not(test),
    expect(
        clippy::wildcard_imports,
        reason = "dozens of names, and all of them say where they are from"
    )
)]
use windows::Win32::Networking::WinHttp::*;
use windows::core::PCWSTR;

use super::steps::Handle;
use crate::host::fetch::Head;
use crate::host::fetch::exchange::latin;

/// `HTTP/1.1 200 OK`, and then a line for each header.
pub(super) fn head_of(request: &Handle) -> Result<Head, String> {
    let mut length = 0;
    let query = |into: Option<*mut c_void>, length: &mut u32| {
        // SAFETY: there is room for as many bytes as `length` says. Without any, it says how many there are.
        unsafe {
            WinHttpQueryHeaders(
                request.0,
                WINHTTP_QUERY_RAW_HEADERS_CRLF,
                PCWSTR::null(),
                into,
                length,
                ptr::null_mut(),
            )
        }
    };
    let _ = query(None, &mut length);
    let mut text = vec![0_u16; length as usize / 2 + 1];
    query(Some(text.as_mut_ptr().cast()), &mut length).map_err(|error| error.message())?;
    text.truncate(length as usize / 2);
    let text = latin(&String::from_utf16_lossy(&text));
    let mut lines = text.split("\r\n");
    let mut first = lines.next().unwrap_or_default().splitn(3, ' ').skip(1);
    let status = first.next().and_then(|status| status.parse().ok());
    Ok(Head {
        status: status.ok_or("the server gave an answer that cannot be read")?,
        status_text: first.next().unwrap_or_default().to_owned(),
        headers: lines
            .filter_map(|line| line.split_once(':'))
            .map(|(name, value)| (name.to_owned(), value.trim().to_owned()))
            .collect(),
    })
}
