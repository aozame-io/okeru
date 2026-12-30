use super::*;

#[test]
fn what_is_joined_comes_apart_again() {
    let all = joined(&[b"open", b""], b"rest").unwrap();
    assert!(is(&all) && !is("ÿ".as_bytes()) && !is(b""));
    let (first, rest) = part(all.strip_prefix(&MARK).unwrap()).unwrap();
    let (second, rest) = part(rest).unwrap();
    assert_eq!(
        (first, second, rest),
        (&b"open"[..], &b""[..], &b"rest"[..])
    );
    assert!(part(&[0]).is_err() && part(&[0, 2, 1]).is_err());
}

/// A machine without anybody can lock, and has to be refused when it opens.
#[cfg(target_os = "macos")]
#[test]
fn the_enclave_locks_without_asking_and_does_not_open() {
    if !crate::person::identity::can() {
        return;
    }
    let whose = Whose {
        id: "io.example.app",
        name: "a",
        prompt: "try it",
    };
    let (key, locked) = match system::lock(&whose, "秘密".as_bytes()) {
        Err(error) if error.kind() == ErrorKind::Unsupported => return,
        said => said.unwrap(),
    };
    assert!(!key.is_empty() && !locked.windows(6).any(|part| part == "秘密".as_bytes()));
    system::unlock_unasked(&key, &locked).unwrap_err();
}

#[cfg(windows)]
#[test]
fn only_the_same_signature_opens() {
    use windows::Security::Cryptography::CryptographicBuffer;
    let of = |name| Whose {
        id: "io.example.app",
        name,
        prompt: "try it",
    };
    let signature = |last: u8| CryptographicBuffer::CreateFromByteArray(&[last; 256]).unwrap();
    let text = "秘密".as_bytes();
    let locked = system::lock_with(&signature(1), &of("a"), text).unwrap();
    let open = |last, name| system::unlock_with(&signature(last), &of(name), &locked);
    assert_eq!(open(1, "a").unwrap(), text);
    assert!(open(2, "a").is_err() && open(1, "b").is_err());
    let empty = system::lock_with(&signature(1), &of("a"), b"").unwrap();
    let empty = system::unlock_with(&signature(1), &of("a"), &empty);
    assert_eq!(empty.unwrap(), b"");
}
