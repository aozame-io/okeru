//! The functions of the system for it (`dns_sd.h`).
use std::ffi::{c_char, c_void};

pub(super) type Service = *mut c_void;
pub(super) type Context = *mut c_void;
type OnBrowse = unsafe extern "C" fn(
    Service,
    u32,
    u32,
    i32,
    *const c_char,
    *const c_char,
    *const c_char,
    Context,
);
type OnResolve = unsafe extern "C" fn(
    Service,
    u32,
    u32,
    i32,
    *const c_char,
    *const c_char,
    u16,
    u16,
    *const u8,
    Context,
);
type OnAddress =
    unsafe extern "C" fn(Service, u32, u32, i32, *const c_char, *const u8, u32, Context);
unsafe extern "C" {
    pub(super) fn DNSServiceBrowse(
        service: *mut Service,
        flags: u32,
        network: u32,
        kind: *const c_char,
        domain: *const c_char,
        then: OnBrowse,
        context: Context,
    ) -> i32;
    pub(super) fn DNSServiceResolve(
        service: *mut Service,
        flags: u32,
        network: u32,
        name: *const c_char,
        kind: *const c_char,
        domain: *const c_char,
        then: OnResolve,
        context: Context,
    ) -> i32;
    pub(super) fn DNSServiceGetAddrInfo(
        service: *mut Service,
        flags: u32,
        network: u32,
        protocol: u32,
        host: *const c_char,
        then: OnAddress,
        context: Context,
    ) -> i32;
    pub(super) fn DNSServiceRefSockFD(service: Service) -> i32;
    pub(super) fn DNSServiceProcessResult(service: Service) -> i32;
    pub(super) fn DNSServiceRefDeallocate(service: Service);
}
