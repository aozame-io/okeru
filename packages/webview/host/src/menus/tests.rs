use super::item::{QUIT, id_of};
use super::*;
use crate::names::{ItemId, WindowName};

#[test]
fn a_line_is_known_again_by_its_id() {
    let of = WindowName::given("WindowId(1)");
    let again = |item: &Item| Chosen::read(&id_of(&of, item));
    let own = Item {
        id: String::from("menu-1 a").try_into().unwrap(),
        ..Item::default()
    };
    let line = What::Line(own.id.clone());
    assert_eq!(again(&own), Some(Chosen::Of(of.clone(), line)));
    for (role, word, _) in Role::OWN {
        assert_eq!(
            serde_json::from_str::<Role>(&format!("{word:?}")).unwrap(),
            role
        );
        let item = Item {
            role: Some(role),
            ..Item::default()
        };
        assert_eq!(again(&item), Some(Chosen::Of(of.clone(), What::Does(role))));
    }
    assert_eq!(Chosen::read(QUIT), Some(Chosen::Quit));
    assert_eq!(Chosen::read("WindowId(1)  tray"), None);
    // The page cannot give a line an id by which it would be another one
    ItemId::try_from(String::from(" quit")).unwrap_err();
}
