//! What is plugged into the computer. Each system has a list of it, and nothing is said to the devices themselves.
use nusb::MaybeFuture;
use serde::{Deserialize, Serialize};
use std::io::{Error, ErrorKind, Result};

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    /// Not every device says it. The number of each single one is left out: a page could know the person again by it.
    pub name: String,
    pub maker: String,
    pub vendor_id: u16,
    pub product_id: u16,
}
/// What a hub says that it is. Others are plugged into it, and it does nothing of its own.
const HUB: u8 = 9;

fn plain(text: Option<&str>) -> String {
    text.unwrap_or_default().trim().to_owned()
}
pub fn list() -> Result<Vec<Device>> {
    let all = match nusb::list_devices().wait() {
        Ok(all) => all,
        Err(error) => {
            let error = Error::from(error);
            // A computer without USB, such as a virtual one
            return if error.kind() == ErrorKind::NotFound {
                Ok(vec![])
            } else {
                Err(error)
            };
        }
    };
    let mut found: Vec<Device> = all
        .filter(|one| one.class() != HUB)
        .map(|one| Device {
            name: plain(one.product_string()),
            maker: plain(one.manufacturer_string()),
            vendor_id: one.vendor_id(),
            product_id: one.product_id(),
        })
        .collect();
    found.sort_by(|one, other| {
        (&one.name, one.vendor_id, one.product_id).cmp(&(
            &other.name,
            other.vendor_id,
            other.product_id,
        ))
    });
    Ok(found)
}
