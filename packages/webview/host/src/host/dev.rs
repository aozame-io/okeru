//! The server of whoever is making the app (`src/dev.ts`), in place of the folder with what is built. `okeru.json` names it, and only
//! in the app that `okeru-webview dev` opens: `pack()` never writes it. It is only a number, so that it cannot lead off this computer.
use crate::host::answer::Answer;
use serde::Deserialize;
use std::borrow::Cow;
use std::io::{self, BufRead, BufReader, Error, ErrorKind, Read, Write};
use std::net::{Ipv4Addr, TcpStream};
use std::num::NonZeroU16;
use wry::http::{HeaderMap, HeaderName, HeaderValue, Method, Request, Response, StatusCode};

#[derive(Clone, Copy, Deserialize)]
pub struct DevServer(NonZeroU16);

/// Between two programs, and not for who asks. Those of the kept ones would lead to an answer without a body, which a web view does not
/// expect from an address of its own.
const OWN: [&str; 9] = [
    "host",
    "connection",
    "keep-alive",
    "transfer-encoding",
    "content-length",
    "accept-encoding",
    "if-none-match",
    "if-modified-since",
    "expect",
];
fn is_own(name: &HeaderName) -> bool {
    OWN.contains(&name.as_str())
}

impl DevServer {
    pub fn answer(self, request: &Request<Vec<u8>>) -> io::Result<Answer> {
        let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, self.0.get()))?;
        let uri = request.uri();
        let path = uri.path_and_query().map_or("/", |path| path.as_str());
        let mut head = format!(
            "{} {path} HTTP/1.1\r\nhost: localhost:{}\r\nconnection: close\r\ncontent-length: {}\r\n",
            request.method(),
            self.0,
            request.body().len()
        )
        .into_bytes();
        for (name, value) in request.headers().iter().filter(|(name, _)| !is_own(name)) {
            head.extend_from_slice(name.as_str().as_bytes());
            head.extend_from_slice(b": ");
            head.extend_from_slice(value.as_bytes());
            head.extend_from_slice(b"\r\n");
        }
        head.extend_from_slice(b"\r\n");
        stream.write_all(&head)?;
        stream.write_all(request.body())?;
        read(BufReader::new(stream), request.method())
    }
    /// A file that the window itself needs.
    pub fn file(self, address: &str) -> io::Result<Vec<u8>> {
        let address = format!("/{}", address.trim_start_matches('/'));
        let request = Request::get(address).body(vec![]).map_err(wrong)?;
        let answer = self.answer(&request)?;
        if answer.status().is_success() {
            Ok(answer.into_body().into_owned())
        } else {
            Err(ErrorKind::NotFound.into())
        }
    }
}

fn wrong(why: impl Into<Box<dyn std::error::Error + Send + Sync>>) -> Error {
    Error::new(ErrorKind::InvalidData, why)
}
fn line(from: &mut impl BufRead) -> io::Result<String> {
    let mut line = String::new();
    if from.read_line(&mut line)? == 0 {
        return Err(ErrorKind::UnexpectedEof.into());
    }
    Ok(line.trim_end().to_owned())
}
fn exactly(from: &mut impl Read, length: usize, into: &mut Vec<u8>) -> io::Result<()> {
    let read = from.take(length as u64).read_to_end(into)?;
    if read < length {
        return Err(ErrorKind::UnexpectedEof.into());
    }
    Ok(())
}

fn read(mut from: impl BufRead, method: &Method) -> io::Result<Answer> {
    let first = line(&mut from)?;
    let status = first.split(' ').nth(1).unwrap_or_default();
    let status = StatusCode::from_bytes(status.as_bytes()).map_err(wrong)?;
    let mut headers = HeaderMap::new();
    loop {
        let line = line(&mut from)?;
        if line.is_empty() {
            break;
        }
        let (name, value) = line
            .split_once(':')
            .ok_or_else(|| wrong("a header without a value"))?;
        headers.append(
            HeaderName::from_bytes(name.as_bytes()).map_err(wrong)?,
            HeaderValue::from_bytes(value.trim().as_bytes()).map_err(wrong)?,
        );
    }
    let said = |name| headers.get(name).and_then(|value| value.to_str().ok());
    let mut body = vec![];
    if method == Method::HEAD
        || status == StatusCode::NO_CONTENT
        || status == StatusCode::NOT_MODIFIED
    {
        // It has none, whatever the headers say of it
    } else if said("transfer-encoding").is_some_and(|how| how.eq_ignore_ascii_case("chunked")) {
        loop {
            let length = line(&mut from)?;
            let length = length.split(';').next().unwrap_or_default().trim();
            let length = usize::from_str_radix(length, 16).map_err(wrong)?;
            if length == 0 {
                break;
            }
            exactly(&mut from, length, &mut body)?;
            line(&mut from)?;
        }
    } else if let Some(length) = said("content-length") {
        exactly(&mut from, length.parse().map_err(wrong)?, &mut body)?;
    } else {
        from.read_to_end(&mut body)?;
    }
    let mut answer = Response::new(Cow::Owned(body));
    *answer.status_mut() = status;
    for (name, value) in headers.iter().filter(|(name, _)| !is_own(name)) {
        answer.headers_mut().append(name, value.clone());
    }
    Ok(answer)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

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
        let server = std::thread::spawn(move || {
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
        assert!(server_at.answer(&request).is_err());
    }
}
