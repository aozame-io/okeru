//! `Windows.Devices.Bluetooth`. There are two kinds: the older one of headphones, and the one that takes little power.
use std::io::{Error, Result};

use windows::Devices::Bluetooth::{BluetoothConnectionStatus, BluetoothDevice, BluetoothLEDevice};
use windows::Devices::Enumeration::DeviceInformation;
use windows::core::HSTRING;

use super::Device;

type Query = windows::core::Result<HSTRING>;

/// Which it is, and what it is called.
fn found(query: Query) -> windows::core::Result<Vec<(HSTRING, String)>> {
    let all = DeviceInformation::FindAllAsyncAqsFilter(&query?)?.join()?;
    all.into_iter()
        .map(|one| Ok((one.Id()?, one.Name()?.to_string_lossy())))
        .collect()
}
fn of_kind(paired: Query, connected: Query) -> windows::core::Result<Vec<Device>> {
    let connected = found(connected)?;
    Ok(found(paired)?
        .into_iter()
        .map(|(id, name)| Device {
            name,
            connected: connected.iter().any(|(other, _)| *other == id),
        })
        .collect())
}
pub fn list() -> Result<Vec<Device>> {
    let now = BluetoothConnectionStatus::Connected;
    let older = of_kind(
        BluetoothDevice::GetDeviceSelectorFromPairingState(true),
        BluetoothDevice::GetDeviceSelectorFromConnectionStatus(now),
    );
    let newer = of_kind(
        BluetoothLEDevice::GetDeviceSelectorFromPairingState(true),
        BluetoothLEDevice::GetDeviceSelectorFromConnectionStatus(now),
    );
    let mut all = older.map_err(Error::other)?;
    // Some are both, such as newer headphones
    for device in newer.map_err(Error::other)? {
        if let Some(known) = all.iter_mut().find(|one| one.name == device.name) {
            known.connected |= device.connected;
        } else {
            all.push(device);
        }
    }
    Ok(all)
}
