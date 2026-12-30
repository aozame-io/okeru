mod ending;
use std::io::{Read as _, Write as _};
use std::net::{TcpListener, TcpStream};
use std::sync::mpsc::{Receiver, channel};
use std::time::Duration;

use super::asked::Begin;
use super::exchange::letters;
use super::*;
use crate::host::connect::Rule;

fn wanted(url: &str, more: &str) -> Begin {
    let line = format!(
        r#"{{"load":"1","url":"{url}","method":"POST","headers":[["x-a","b"],["Host","evil"]],{more}}}"#
    );
    Begin::read(line.as_bytes()).unwrap()
}
fn home() -> Vec<Rule> {
    vec![Rule::try_from("http://127.0.0.1:*".to_owned()).unwrap()]
}
fn begin_with(fetches: &Arc<Fetches>, begin: Begin) -> Answer {
    let (number, exchange) = fetches.enter(&begin.wanted.load).unwrap();
    match begin.go(&home(), exchange) {
        Ok(()) => json(&number),
        Err(refused) => refused,
    }
}
/// What the page gets, once it gets it.
fn asked(ask: impl FnOnce(Reply)) -> Receiver<Answer> {
    let (give, take) = channel();
    ask(Reply(Some(Box::new(move |answer| {
        let _ = give.send(answer);
    }))));
    take
}
fn now(ask: impl FnOnce(Reply)) -> (u16, Vec<u8>) {
    let answer = asked(ask).recv_timeout(Duration::from_secs(20)).unwrap();
    (answer.status().as_u16(), answer.into_body().into_owned())
}
fn ask(fetches: &Arc<Fetches>, asked: Asked, body: &[u8], reply: Reply) {
    let about = r#"{"id":"io.example.app","name":"a","version":"1.0.0","allow":[],"kinds":[],"links":[],"reuses":false}"#;
    let about = Arc::new(serde_json::from_str(about).unwrap());
    let give = Box::new(move |answer| reply.give(answer));
    fetches.answer(asked, body, &about, give);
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
/// All of an answer, as a page reads it: one piece after the other until there is nothing in one.
fn all_of(fetches: &Arc<Fetches>, number: FetchNumber) -> Vec<u8> {
    let mut came = vec![];
    loop {
        let (status, piece) = now(|reply| more(fetches, number, reply));
        assert_eq!(status, 200, "{}", letters(&piece));
        if piece.is_empty() {
            return came;
        }
        came.extend(piece);
    }
}
/// A server for one request, on a thread of its own.
fn server<T: Send + 'static>(
    serve: impl FnOnce(TcpStream) -> T + Send + 'static,
) -> (String, thread::JoinHandle<T>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = format!("http://{}/a?b=c", listener.local_addr().unwrap());
    let thread = thread::spawn(move || serve(listener.accept().unwrap().0));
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
    let number = number(&begin_with(&fetches, begin));
    let (status, head) = now(|reply| head(&fetches, number, reply));
    assert_eq!(status, 200);
    let head: serde_json::Value = serde_json::from_slice(&head).unwrap();
    assert_eq!(head["status"], 201);
    let text = if cfg!(target_os = "macos") {
        ""
    } else {
        "Made"
    };
    assert_eq!(head["statusText"], text);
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
        let asked = heard(&mut stream, b"\r\n0\r\n\r\n");
        stream
            .write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\n\r\n2\r\nhe\r\n")
            .unwrap();
        // The page has the first piece while the server still has more to say
        go_on.recv().unwrap();
        stream.write_all(b"3\r\nllo\r\n0\r\n\r\n").unwrap();
        asked
    });
    let fetches = Arc::<Fetches>::default();
    let begin = wanted(&address, r#""body":{"pieces":null}"#);
    let number = number(&begin_with(&fetches, begin));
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

/// On a Mac so many may wait at once for all of the window (`HELD`), and one test here uses them all up.
static WAITING: Mutex<()> = Mutex::new(());

#[test]
fn the_server_waits_for_a_page_that_reads_nothing() {
    const ALL: usize = 1024 * 1024 * 1024;
    let _alone = locked(&WAITING);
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
    let number = number(&begin_with(
        &fetches,
        wanted(&address, r#""body":"nothing""#),
    ));
    assert_eq!(now(|reply| head(&fetches, number, reply)).0, 200);
    let left = thread.join().unwrap();
    // What stands in between holds some of it
    assert!(left < ALL / 16, "{left}");
    fetches.stop(number);
}

#[test]
fn a_page_that_reads_late_gets_all_of_it_and_holds_up_nobody() {
    // More than may wait at once on a Mac
    const MANY: usize = 40;
    let _alone = locked(&WAITING);
    let whole: Vec<u8> = (0..800_000_u32).flat_map(u32::to_le_bytes).collect();
    let fetches = Arc::<Fetches>::default();
    let begin = |body: Vec<u8>| {
        let (address, thread) = server(move |mut stream| {
            heard(&mut stream, b"\r\n\r\n");
            let head = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n", body.len());
            stream.write_all(head.as_bytes()).unwrap();
            stream.write_all(&body).unwrap();
        });
        let wanted = wanted(&address, r#""body":"nothing""#);
        let number = number(&begin_with(&fetches, wanted));
        assert_eq!(now(|reply| head(&fetches, number, reply)).0, 200);
        (number, thread)
    };
    let late: Vec<_> = (0..MANY).map(|_| begin(whole.clone())).collect();
    thread::sleep(Duration::from_millis(500));
    let (other, thread) = begin(b"at once".to_vec());
    assert_eq!(all_of(&fetches, other), b"at once");
    thread.join().unwrap();
    for (number, thread) in late {
        // It is too long to be shown
        // ast-grep-ignore: assert-eq
        assert!(all_of(&fetches, number) == whole);
        thread.join().unwrap();
    }
}

/// What is told on several threads at once could come in another order, and the end before the last piece.
#[test]
fn many_small_pieces_and_the_end_right_after_them_come_in_order() {
    const PIECES: u32 = 5000;
    let fetches = Arc::<Fetches>::default();
    let whole: Vec<u8> = (0..PIECES).flat_map(u32::to_le_bytes).collect();
    let begun: Vec<_> = (0..20)
        .map(|_| {
            let (address, thread) = server(|mut stream| {
                heard(&mut stream, b"\r\n\r\n");
                stream.set_nodelay(true).unwrap();
                let head = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n";
                stream.write_all(head).unwrap();
                for piece in 0..PIECES {
                    let mut chunk = b"4\r\n".to_vec();
                    chunk.extend(piece.to_le_bytes());
                    chunk.extend(b"\r\n");
                    if piece == PIECES - 1 {
                        chunk.extend(b"0\r\n\r\n");
                    }
                    stream.write_all(&chunk).unwrap();
                }
            });
            let wanted = wanted(&address, r#""body":"nothing""#);
            (number(&begin_with(&fetches, wanted)), thread)
        })
        .collect();
    for (number, thread) in begun {
        // It is too long to be shown
        // ast-grep-ignore: assert-eq
        assert!(all_of(&fetches, number) == whole);
        thread.join().unwrap();
    }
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
    let number = number(&begin_with(
        &fetches,
        wanted(&address, r#""body":"nothing""#),
    ));
    let head = now(|reply| head(&fetches, number, reply)).1;
    let head: serde_json::Value = serde_json::from_slice(&head).unwrap();
    assert_eq!(head["status"], 302);
}
