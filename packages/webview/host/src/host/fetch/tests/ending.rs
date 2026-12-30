//! Requests that end before they are done, and those that fail.
use super::*;

#[test]
fn a_request_that_is_stopped_ends_for_both() {
    let (tell, told) = channel();
    let (address, thread) = server(move |mut stream| {
        heard(&mut stream, b"\r\n\r\n");
        tell.send(()).unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(10)))
            .unwrap();
        // The other side has gone
        stream.read(&mut [0; 10]).map_or(true, |length| length == 0)
    });
    let fetches = Arc::<Fetches>::default();
    let number = number(&begin_with(
        &fetches,
        wanted(&address, r#""body":"nothing""#),
    ));
    let beginning = asked(|reply| head(&fetches, number, reply));
    // Stopped before that, it never gets to the server, which would wait for it forever
    told.recv_timeout(Duration::from_secs(20)).unwrap();
    beginning
        .recv_timeout(Duration::from_millis(500))
        .unwrap_err();
    fetches.stop(number);
    let answer = beginning.recv_timeout(Duration::from_secs(5)).unwrap();
    assert_eq!(answer.status(), 400);
    assert!(thread.join().unwrap());
    assert_eq!(now(|reply| more(&fetches, number, reply)).0, 400);
}

#[test]
fn another_load_of_the_page_ends_what_the_one_before_began() {
    let (address, _thread) = server(|mut stream| heard(&mut stream, b"never"));
    let fetches = Arc::<Fetches>::default();
    let first = number(&begin_with(
        &fetches,
        wanted(&address, r#""body":"nothing""#),
    ));
    let beginning = asked(|reply| head(&fetches, first, reply));
    let mut later = wanted(&address, r#""body":"nothing""#);
    later.wanted.load = Load("2".into());
    begin_with(&fetches, later);
    let answer = beginning.recv_timeout(Duration::from_secs(5)).unwrap();
    assert_eq!(answer.status(), 400);
    fetches.stop_all();
}

#[test]
fn what_cannot_be_reached_is_said() {
    let free = TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap();
    let fetches = Arc::<Fetches>::default();
    let begin = wanted(&format!("http://{free}/"), r#""body":"nothing""#);
    let number = number(&begin_with(&fetches, begin));
    let (status, why) = now(|reply| head(&fetches, number, reply));
    assert_eq!(status, 400);
    assert!(why.len() > 5, "{}", letters(&why));
    let begin = wanted("http://example.com/", r#""body":"nothing""#);
    let refused = begin_with(&fetches, begin);
    assert_eq!(refused.status(), 403);
    assert!(letters(refused.body()).contains("http://example.com"));
}

#[test]
fn what_cannot_be_sent_is_refused() {
    let read = |headers: &str, method: &str| {
        let line = format!(
            r#"{{"load":"1","url":"https://a.example/","method":"{method}","headers":{headers},"body":"nothing"}}"#
        );
        Begin::read(line.as_bytes()).is_ok()
    };
    assert!(read(r#"[["a","b"]]"#, "GET"));
    assert!(!read("[]", "CONNECT") && !read("[]", "TRACE") && !read("[]", "A B"));
    assert!(!read("[]", "connect") && !read("[]", "TRACK"));
    let many: Vec<_> = (0..40_000)
        .map(|at| [format!("a{at}"), "b".into()])
        .collect();
    assert!(!read(&serde_json::to_string(&many).unwrap(), "GET"));
    assert!(!read(r#"[["a","b\r\nc: d"]]"#, "GET"));
    assert!(!read(r#"[["a b","c"]]"#, "GET"));
    assert!(!read(r#"[["a","あ"]]"#, "GET"));
}

/// Else the server would keep half of it as if it were all.
#[test]
fn what_is_stopped_halfway_is_not_taken_for_all() {
    for _ in 0..5 {
        let (tell, told) = channel();
        let (address, thread) = server(move |mut stream| {
            let mut all = heard(&mut stream, b"half\r\n");
            tell.send(()).unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(10)))
                .unwrap();
            let mut rest = vec![];
            let _ = stream.read_to_end(&mut rest);
            all += &letters(&rest);
            all
        });
        let fetches = Arc::<Fetches>::default();
        let number = number(&begin_with(
            &fetches,
            wanted(&address, r#""body":{"pieces":null}"#),
        ));
        assert_eq!(now(|reply| send(&fetches, number, b"half", reply)).0, 200);
        // Stopped before that, there is no half of it at the server
        told.recv_timeout(Duration::from_secs(20)).unwrap();
        fetches.stop(number);
        let all = thread.join().unwrap();
        assert!(!all.ends_with("0\r\n\r\n"), "{all}");
    }
}

#[test]
fn a_piece_that_nobody_takes_is_answered() {
    let (address, _thread) = server(|mut stream| {
        heard(&mut stream, b"\r\n\r\n");
        std::thread::sleep(Duration::from_secs(5));
    });
    let fetches = Arc::<Fetches>::default();
    let number = number(&begin_with(
        &fetches,
        wanted(&address, r#""body":{"pieces":null}"#),
    ));
    // More than all that stands in between holds
    let piece = vec![7; 8 * 1024 * 1024];
    let waiting: Vec<_> = (0..8)
        .map(|_| asked(|reply| send(&fetches, number, &piece, reply)))
        .collect();
    std::thread::sleep(Duration::from_millis(500));
    fetches.stop(number);
    for one in waiting {
        one.recv_timeout(Duration::from_secs(5)).unwrap();
    }
}

#[test]
fn what_an_older_page_asks_ends_nothing_of_the_new_one() {
    let fetches = Arc::<Fetches>::default();
    let (_, old) = fetches.enter(&Load("1".into())).unwrap();
    let (_, new) = fetches.enter(&Load("2".into())).unwrap();
    assert!(old.is_over());
    // It has only now found out where the name leads to
    let begin = wanted("http://127.0.0.1:1/", r#""body":"nothing""#);
    assert_eq!(begin.go(&home(), old).unwrap_err().status(), 400);
    assert!(!new.is_over());
    fetches.stop_all();
    assert!(new.is_over());
    assert!(fetches.enter(&Load("2".into())).is_err());
}

#[test]
fn there_is_an_end_to_how_many_run_at_once() {
    let fetches = Arc::<Fetches>::default();
    let load = Load("1".into());
    let all: Vec<_> = (0..MOST).map(|_| fetches.enter(&load).unwrap()).collect();
    assert!(fetches.enter(&load).is_err());
    all[0].1.stop();
    fetches.enter(&load).unwrap();
}
/// Windows would do so for a server at home, with the name and the password of the person.
#[test]
fn nobody_logs_in_by_itself() {
    for way in ["Negotiate", "NTLM", "Basic realm=a"] {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}/a", listener.local_addr().unwrap());
        let (tell, told) = channel();
        // A Mac asks once more, sometimes over another connection, and is told the same
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let (mut stream, tell) = (stream.unwrap(), tell.clone());
                std::thread::spawn(move || {
                    let mut all = String::new();
                    let mut some = [0; 4096];
                    while let Ok(length @ 1..) = stream.read(&mut some) {
                        all += &letters(&some[..length]);
                        if all.ends_with("\r\n\r\n") {
                            let _ = tell.send(std::mem::take(&mut all));
                            let head = format!(
                                "HTTP/1.1 401 No\r\nWWW-Authenticate: {way}\r\nContent-Length: 0\r\n\r\n"
                            );
                            let _ = stream.write_all(head.as_bytes());
                        }
                    }
                });
            }
        });
        let fetches = Arc::<Fetches>::default();
        let number = number(&begin_with(
            &fetches,
            wanted(&address, r#""body":"nothing""#),
        ));
        let (status, head) = now(|reply| head(&fetches, number, reply));
        assert_eq!(status, 200, "{way}: {}", letters(&head));
        let head: serde_json::Value = serde_json::from_slice(&head).unwrap();
        assert_eq!(head["status"], 401, "{way}");
        // All that is asked comes before the answer does
        let asked: Vec<String> = told.try_iter().collect();
        assert_ne!(asked.len(), 0);
        for one in asked {
            assert!(!one.to_lowercase().contains("authorization"), "{one}");
        }
    }
}
