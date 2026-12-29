use super::*;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::mpsc::{Receiver, channel};
use std::time::Duration;

fn wanted(url: &str, more: &str) -> Begin {
    let line = format!(
        r#"{{"load":"1","url":"{url}","method":"POST","headers":[["x-a","b"],["Host","evil"]],{more}}}"#
    );
    Begin::read(line.as_bytes()).unwrap()
}
fn home() -> Vec<Rule> {
    vec![Rule::try_from("http://127.0.0.1:*".to_owned()).unwrap()]
}
/// What the page gets, once it gets it.
fn asked(ask: impl FnOnce(Reply)) -> Receiver<Answer> {
    let (give, take) = channel();
    ask(Box::new(move |answer| {
        let _ = give.send(answer);
    }));
    take
}
fn now(ask: impl FnOnce(Reply)) -> (u16, Vec<u8>) {
    let answer = asked(ask).recv_timeout(Duration::from_secs(20)).unwrap();
    (answer.status().as_u16(), answer.into_body().into_owned())
}
fn ask(fetches: &Arc<Fetches>, asked: Asked, body: &[u8], reply: Reply) {
    let about = r#"{"id":"io.example.app","name":"a","allow":[]}"#;
    let about = Arc::new(serde_json::from_str(about).unwrap());
    fetches.answer(asked, body, &about, reply);
}
fn head(fetches: &Arc<Fetches>, number: FetchNumber, reply: Reply) {
    ask(fetches, Asked::Head(number), b"", reply);
}
fn more(fetches: &Arc<Fetches>, number: FetchNumber, reply: Reply) {
    ask(fetches, Asked::More(number), b"", reply);
}
fn send(fetches: &Arc<Fetches>, number: FetchNumber, piece: &[u8], reply: Reply) {
    ask(fetches, Asked::Send(number), piece, reply);
}
fn sent(fetches: &Arc<Fetches>, number: FetchNumber, reply: Reply) {
    ask(fetches, Asked::Sent(number), b"", reply);
}
/// A server for one request, on a thread of its own.
fn server<T: Send + 'static>(
    serve: impl FnOnce(TcpStream) -> T + Send + 'static,
) -> (String, std::thread::JoinHandle<T>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = format!("http://{}/a?b=c", listener.local_addr().unwrap());
    let thread = std::thread::spawn(move || serve(listener.accept().unwrap().0));
    (address, thread)
}
fn heard(stream: &mut TcpStream, end: &[u8]) -> String {
    let mut all = vec![];
    let mut some = [0; 4096];
    while !all.ends_with(end) {
        let length = stream.read(&mut some).unwrap();
        assert!(length > 0, "{}", letters(&all));
        all.extend_from_slice(&some[..length]);
    }
    letters(&all)
}
fn number(answer: &Answer) -> FetchNumber {
    let text = String::from_utf8(answer.body().to_vec()).unwrap();
    assert_eq!(answer.status(), 200, "{text}");
    text.parse().unwrap()
}

#[test]
fn what_is_sent_and_what_comes_back() {
    let (address, thread) = server(|mut stream| {
        let asked = heard(&mut stream, b"milk");
        stream
            .write_all(b"HTTP/1.1 201 Made\r\nSet-Cookie: a=1\r\nSet-Cookie: b=2\r\nX-Odd: \xff\r\nContent-Length: 5\r\n\r\nhello")
            .unwrap();
        asked
    });
    let fetches = Arc::<Fetches>::default();
    let mut begin = wanted(&address, r#""body":"whole""#);
    begin.whole = b"milk".to_vec();
    let number = number(&fetches.begin(begin, &home()));
    let (status, head) = now(|reply| head(&fetches, number, reply));
    assert_eq!(status, 200);
    let head: serde_json::Value = serde_json::from_slice(&head).unwrap();
    assert_eq!(head["status"], 201);
    assert_eq!(head["statusText"], "Made");
    let headers = head["headers"].to_string().to_lowercase();
    assert!(
        headers.contains("a=1") && headers.contains("b=2"),
        "{headers}"
    );
    assert!(headers.contains(r#"["x-odd","#), "{headers}");
    assert_eq!(
        now(|reply| more(&fetches, number, reply)),
        (200, b"hello".to_vec())
    );
    assert_eq!(now(|reply| more(&fetches, number, reply)), (200, vec![]));
    let asked = thread.join().unwrap();
    assert!(asked.starts_with("POST /a?b=c HTTP/1.1\r\n"), "{asked}");
    let asked = asked.to_lowercase();
    assert!(asked.contains("\r\nx-a: b\r\n"), "{asked}");
    assert!(asked.contains("\r\ncontent-length: 4\r\n"), "{asked}");
    assert!(!asked.contains("evil"), "{asked}");
}

#[test]
fn pieces_go_and_come_one_by_one() {
    let (go, go_on) = channel::<()>();
    let (address, thread) = server(move |mut stream| {
        let asked = heard(&mut stream, b"0\r\n\r\n");
        stream
            .write_all(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n2\r\nhe\r\n")
            .unwrap();
        // The page has the first piece while the server still has more to say
        go_on.recv().unwrap();
        stream.write_all(b"3\r\nllo\r\n0\r\n\r\n").unwrap();
        asked
    });
    let fetches = Arc::<Fetches>::default();
    let begin = wanted(&address, r#""body":{"pieces":null}"#);
    let number = number(&fetches.begin(begin, &home()));
    let first = now(|reply| send(&fetches, number, b"one", reply));
    assert_eq!(first.0, 200);
    let second = now(|reply| send(&fetches, number, b"two", reply));
    assert_eq!(second.0, 200);
    assert_eq!(now(|reply| sent(&fetches, number, reply)).0, 200);
    assert_eq!(now(|reply| head(&fetches, number, reply)).0, 200);
    assert_eq!(now(|reply| more(&fetches, number, reply)).1, b"he");
    go.send(()).unwrap();
    assert_eq!(now(|reply| more(&fetches, number, reply)).1, b"llo");
    assert_eq!(now(|reply| more(&fetches, number, reply)), (200, vec![]));
    let asked = thread.join().unwrap();
    assert!(asked.contains("one") && asked.contains("two"), "{asked}");
}

#[test]
fn the_server_waits_for_a_page_that_reads_nothing() {
    const ALL: usize = 64 * 1024 * 1024;
    let (address, thread) = server(|mut stream| {
        heard(&mut stream, b"\r\n\r\n");
        let head = format!("HTTP/1.1 200 OK\r\nContent-Length: {ALL}\r\n\r\n");
        stream.write_all(head.as_bytes()).unwrap();
        stream
            .set_write_timeout(Some(Duration::from_secs(1)))
            .unwrap();
        let piece = vec![7; 64 * 1024];
        let mut left = 0;
        while left < ALL {
            match stream.write(&piece) {
                Ok(length) => left += length,
                Err(_) => break,
            }
        }
        left
    });
    let fetches = Arc::<Fetches>::default();
    let number = number(&fetches.begin(wanted(&address, r#""body":"nothing""#), &home()));
    assert_eq!(now(|reply| head(&fetches, number, reply)).0, 200);
    let left = thread.join().unwrap();
    assert!(left < ALL / 2, "{left}");
    fetches.stop(number);
}

#[test]
fn a_request_that_is_stopped_ends_for_both() {
    let (address, thread) = server(|mut stream| {
        heard(&mut stream, b"\r\n\r\n");
        stream
            .set_read_timeout(Some(Duration::from_secs(10)))
            .unwrap();
        // The other side has gone
        stream.read(&mut [0; 10]).map_or(true, |length| length == 0)
    });
    let fetches = Arc::<Fetches>::default();
    let number = number(&fetches.begin(wanted(&address, r#""body":"nothing""#), &home()));
    let beginning = asked(|reply| head(&fetches, number, reply));
    assert!(beginning.recv_timeout(Duration::from_millis(500)).is_err());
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
    let first = number(&fetches.begin(wanted(&address, r#""body":"nothing""#), &home()));
    let beginning = asked(|reply| head(&fetches, first, reply));
    let mut later = wanted(&address, r#""body":"nothing""#);
    later.wanted.load = Load("2".into());
    fetches.begin(later, &home());
    let answer = beginning.recv_timeout(Duration::from_secs(5)).unwrap();
    assert_eq!(answer.status(), 400);
    fetches.stop_all();
}

#[test]
fn a_redirect_is_for_the_page_to_follow() {
    let (address, _thread) = server(|mut stream| {
        heard(&mut stream, b"\r\n\r\n");
        stream
            .write_all(
                b"HTTP/1.1 302 Found\r\nLocation: http://127.0.0.2/\r\nContent-Length: 0\r\n\r\n",
            )
            .unwrap();
    });
    let fetches = Arc::<Fetches>::default();
    let number = number(&fetches.begin(wanted(&address, r#""body":"nothing""#), &home()));
    let head = now(|reply| head(&fetches, number, reply)).1;
    let head: serde_json::Value = serde_json::from_slice(&head).unwrap();
    assert_eq!(head["status"], 302);
}

#[test]
fn what_cannot_be_reached_is_said() {
    let free = TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap();
    let fetches = Arc::<Fetches>::default();
    let begin = wanted(&format!("http://{free}/"), r#""body":"nothing""#);
    let number = number(&fetches.begin(begin, &home()));
    let (status, why) = now(|reply| head(&fetches, number, reply));
    assert_eq!(status, 400);
    assert!(why.len() > 5, "{}", letters(&why));
    let begin = wanted("http://example.com/", r#""body":"nothing""#);
    let refused = fetches.begin(begin, &home());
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
    assert!(!read(r#"[["a","b\r\nc: d"]]"#, "GET"));
    assert!(!read(r#"[["a b","c"]]"#, "GET"));
    assert!(!read(r#"[["a","あ"]]"#, "GET"));
}
