use std::os::unix::fs::PermissionsExt;
use std::sync::mpsc::channel;

use wry::http::StatusCode;

use super::*;

/// What a page gets for each of so many frames that it sends to a program that reads nothing.
#[test]
fn does_not_hold_all_for_a_program_that_does_not_read() {
    let folder = std::env::temp_dir().join(format!("okeru-link-{}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();
    let path = folder.join("helper");
    std::fs::write(&path, "#!/bin/sh\nexec sleep 5\n").unwrap();
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
    let links = Arc::new(Links::new(path, false, false));
    let send = |number, turn| {
        let (says, hears) = channel();
        let give: Give = Box::new(move |answer| says.send(answer.status()).unwrap());
        let frame = Ok(vec![0; MOST_HELD / 2]);
        links.send(number, Turn(turn), frame, false, give);
        hears.recv().unwrap()
    };
    let page = links.open();
    let answers: Vec<_> = (0..5).map(|turn| send(page, turn)).collect();
    assert_eq!(
        answers[..3],
        [StatusCode::OK; 3],
        "the third is the one that is too much"
    );
    assert_eq!(answers[3..], [StatusCode::GONE; 2]);
    // Nor does it take more from a page that begins anew
    assert_eq!(send(links.open(), 0), StatusCode::GONE);
    std::fs::remove_dir_all(folder).unwrap();
}
