use std::io::{Error, Result};
use std::mem;
use std::sync::LazyLock;

/// Asked for once: the system counts each time that it was given out.
#[expect(
    deprecated,
    reason = "the other crate has the same, and would be one more"
)]
static HOST: LazyLock<libc::mach_port_t> = LazyLock::new(|| {
    // SAFETY: it takes nothing
    unsafe { libc::mach_host_self() }
});

/// What the system counts about the whole computer, in a form of `T`.
///
/// # Safety `T` is the form of `flavor`, and has only numbers.
pub unsafe fn count<T>(flavor: libc::c_int) -> Result<T> {
    // SAFETY: only numbers, which may be 0
    let mut said: T = unsafe { mem::zeroed() };
    let mut size = u32::try_from(size_of::<T>() / 4).map_err(Error::other)?;
    // SAFETY: `size` says how much room there is, in numbers of 4 bytes. An older system fills less of it
    let failed =
        unsafe { libc::host_statistics64(*HOST, flavor, (&raw mut said).cast(), &raw mut size) };
    if failed == 0 {
        Ok(said)
    } else {
        Err(Error::other(format!("the system gives no count: {failed}")))
    }
}
