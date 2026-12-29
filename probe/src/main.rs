#![allow(dead_code)]
#[path = "../../packages/webview/host/src/network.rs"]
mod network;
mod names {
    use serde::Deserialize;
    #[derive(Clone, Debug, Deserialize)]
    pub struct ServiceType(pub String);
    impl AsRef<str> for ServiceType {
        fn as_ref(&self) -> &str {
            &self.0
        }
    }
}
fn main() {
    let search = network::Search {
        service: names::ServiceType("_okeru-test._tcp".to_owned()),
        wait: network::Wait::try_from(5000).unwrap(),
    };
    println!("found: {:#?}", network::find(&search));
}
