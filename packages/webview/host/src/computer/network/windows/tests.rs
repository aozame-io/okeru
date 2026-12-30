use super::known::name_in;
use super::*;

#[test]
fn a_name_is_without_its_service() {
    let name = |way| name_in(way, "_ipp._tcp");
    assert_eq!(name("居間._ipp._tcp.local").as_deref(), Some("居間"));
    assert_eq!(name(r"a\.b\\c._ipp._tcp.local").as_deref(), Some(r"a.b\c"));
    assert_eq!(name("a._http._tcp.local"), None);
    assert_eq!(name("い"), None);
}

#[test]
fn a_device_is_known_once_all_of_it_was_said() {
    let way = "居間._ipp._tcp.local";
    let mut known = Known::default();
    let mut hear = |record| {
        known.hear(record, "_ipp._tcp");
        known.device("居間", way)
    };
    let lies = |address: &str| Record::Lies("Printer.local".into(), address.parse().unwrap());
    assert_eq!(hear(Record::Is(way.into())), None);
    assert_eq!(hear(Record::Is(way.into())), None);
    let at = ("printer.local".into(), 631);
    assert_eq!(hear(Record::At(way.to_uppercase(), at)), None);
    assert_eq!(hear(Record::Says(way.into(), BTreeMap::new())), None);
    assert!(hear(lies("fe80::1")).is_some());
    assert!(hear(lies("192.168.1.20")).is_some());
    let device = hear(lies("fe80::1")).unwrap();
    assert_eq!(device.address.to_string(), "192.168.1.20");
    assert_eq!((device.host.as_str(), device.port), ("printer.local", 631));
    assert_eq!(known.all().len(), 1);
}
