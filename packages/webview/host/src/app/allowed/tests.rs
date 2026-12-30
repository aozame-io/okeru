use super::*;

#[test]
fn only_what_was_said_is_allowed() {
    let allowed = Allowed::new(vec![What::Camera]);
    assert!(matches!(
        allowed.answer(PermissionKind::Camera),
        PermissionResponse::Allow
    ));
    assert!(matches!(
        allowed.answer(PermissionKind::Microphone),
        PermissionResponse::Deny
    ));
}
