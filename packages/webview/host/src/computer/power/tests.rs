use std::path::Path;
use std::{env, fs, process};

use super::system::read_in;
use super::{Power, WITHOUT};

fn supply(folder: &Path, name: &str, files: &[(&str, &str)]) {
    let folder = folder.join(name);
    fs::create_dir_all(&folder).unwrap();
    for (file, text) in files {
        fs::write(folder.join(file), format!("{text}\n")).unwrap();
    }
}

#[test]
fn a_battery_is_read_and_not_that_of_a_mouse() {
    let folder = env::temp_dir().join(format!("okeru-power-{}", process::id()));
    let mouse = [("type", "Battery"), ("scope", "Device"), ("capacity", "5")];
    supply(&folder, "hidpp_battery_0", &mouse);
    assert_eq!(read_in(&folder), WITHOUT);
    supply(&folder, "AC", &[("type", "Mains"), ("online", "0")]);
    let battery = |state| [("type", "Battery"), ("capacity", "42"), ("status", state)];
    supply(&folder, "BAT0", &battery("Discharging"));
    let used = Power {
        battery: Some(0.42),
        is_charging: false,
        is_plugged_in: false,
    };
    assert_eq!(read_in(&folder), used);
    supply(&folder, "AC", &[("online", "1")]);
    supply(&folder, "BAT0", &battery("Charging"));
    let charged = Power {
        is_charging: true,
        is_plugged_in: true,
        ..used
    };
    assert_eq!(read_in(&folder), charged);
    fs::remove_dir_all(folder).unwrap();
    assert_eq!(read_in(Path::new("/none")), WITHOUT);
}
