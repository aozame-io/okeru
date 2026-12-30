use super::*;

#[test]
fn this_computer_is_known() {
    let device = read().unwrap();
    assert_ne!(device.name, "");
    assert!(device.addresses.iter().all(is_for_others), "{device:?}");
}

#[test]
fn only_addresses_that_others_can_use_are_given() {
    for (address, is_given) in [
        ("192.168.1.5", true),
        ("2001:db8::5", true),
        ("fd00::5", true),
        ("127.0.0.1", false),
        ("169.254.3.4", false),
        ("::1", false),
        ("fe80::1", false),
    ] {
        assert_eq!(
            is_for_others(&address.parse().unwrap()),
            is_given,
            "{address}"
        );
    }
}
