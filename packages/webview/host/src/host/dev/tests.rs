use std::net::TcpListener;
use std::thread;

use super::*;

#[test]
fn it_is_only_a_port_of_this_computer() {
    let is_port = |text| serde_json::from_str::<DevServer>(text).is_ok();
    assert!(is_port("5173"));
    for wrong in [
        "0",
        "65536",
        "-1",
        "\"5173\"",
        "\"example.com\"",
        "{}",
        "true",
    ] {
        assert!(!is_port(wrong), "{wrong}");
    }
}

#[test]
fn an_answer_is_read_however_long_it_is_said_to_be() {
    let body = |said: &str| {
        let answer = read(said.as_bytes(), &Method::GET)?;
        Ok::<_, Error>(String::from_utf8(answer.into_body().into_owned()).unwrap())
    };
    for right in [
        "HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nhello and more",
        "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n2\r\nhe\r\n3;a=b\r\nllo\r\n0\r\n\r\n",
        "HTTP/1.1 200 OK\r\n\r\nhello",
    ] {
        assert_eq!(body(right).unwrap(), "hello", "{right}");
    }
    for wrong in [
        "",
        "hello\r\n\r\n",
        "HTTP/1.1 200 OK\r\nContent-Length: 9\r\n\r\nhello",
        "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n9\r\nhello",
        "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nhello\r\n",
    ] {
        assert!(body(wrong).is_err(), "{wrong}");
    }
    let kept = "HTTP/1.1 304 Not Modified\r\nContent-Length: 9\r\nX-A: 1\r\n\r\n";
    let kept = read(kept.as_bytes(), &Method::GET).unwrap();
    assert_eq!(kept.headers().len(), 1);
}

#[test]
fn what_the_page_asks_reaches_the_server() {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    let port = listener.local_addr().unwrap().port();
    let server = thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut asked = vec![0; 1000];
        let mut length = 0;
        while !asked[..length].ends_with(b"milk") {
            length += stream.read(&mut asked[length..]).unwrap();
        }
        stream
            .write_all(b"HTTP/1.1 201 Created\r\ncontent-type: a/b\r\n\r\nyes")
            .unwrap();
        String::from_utf8(asked[..length].to_vec()).unwrap()
    });
    let request = Request::post("app://localhost/api/a?b=c")
        .header("accept", "text/css")
        .header("host", "other")
        .body(b"milk".to_vec())
        .unwrap();
    let server_at = DevServer(NonZeroU16::new(port).unwrap());
    let answer = server_at.answer(&request).unwrap();
    assert_eq!(answer.status(), StatusCode::CREATED);
    assert_eq!(answer.headers()["content-type"], "a/b");
    assert_eq!(answer.body().as_ref(), b"yes");
    let asked = server.join().unwrap();
    assert!(asked.starts_with("POST /api/a?b=c HTTP/1.1\r\n"), "{asked}");
    assert!(asked.contains("\r\naccept: text/css\r\n"), "{asked}");
    assert_eq!(asked.matches("host: ").count(), 1, "{asked}");
    server_at.answer(&request).unwrap_err();
}
