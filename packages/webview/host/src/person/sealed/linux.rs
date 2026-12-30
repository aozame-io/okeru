//! `seal` has said no before it comes here.
use super::{Error, ErrorKind, Result, Whose};

pub fn lock(_: &Whose<'_>, _: &[u8]) -> Result<(Vec<u8>, Vec<u8>)> {
    Err(Error::from(ErrorKind::Unsupported))
}

pub fn unlock(_: &Whose<'_>, _: &[u8], _: &[u8]) -> Result<Vec<u8>> {
    Err(Error::from(ErrorKind::Unsupported))
}
