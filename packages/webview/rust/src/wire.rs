//! What the helper and the window say to each other, and by way of the window the page (`src/page/link.ts`, `host/src/programs/link.rs`).
//!
//! Each frame is three numbers of 32 bits, the smallest byte first: which page, and how long the head and the body are. The head is JSON.
use serde::{Deserialize, Serialize};
use std::io::{self, Read, Write};

/// Of a page that is open. When it is loaded again, it is another one.
pub type PageNumber = u32;
/// Of what one side has begun, by its own count.
pub type Id = u32;

/// How many bytes of a stream may be on their way before the other side has taken them.
pub const ROOM: usize = 8 * 1024 * 1024;
/// How much goes at once. What is longer is a stream, also where the function gets it whole.
pub const PIECE: usize = 1024 * 1024;

/// What stands in the JSON as `{ [mark]: 0 }`, by its place in the list.
#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Part {
    /// So many bytes of the body, after the JSON and the parts before.
    Bytes(usize),
    /// Bytes that come as a stream because they are many.
    Long {
        stream: Id,
        size: usize,
    },
    Stream(Id),
    /// Where a file is that the person has given to the page. Only the window writes this.
    File(String),
}
/// The body begins with JSON.
#[derive(Debug, Deserialize, Serialize)]
pub struct Packed {
    /// The length of the JSON.
    pub json: usize,
    pub mark: String,
    #[serde(default)]
    pub parts: Vec<Part>,
}
#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Head {
    /// Either side calls a function of the other.
    Call {
        id: Id,
        name: String,
        packed: Packed,
    },
    Answer {
        id: Id,
        packed: Packed,
    },
    Fail {
        id: Id,
        error: String,
    },
    /// Who called does not wait any more.
    Stop {
        id: Id,
    },
    /// Of a stream. Without `packed` the body is bytes, and else one value.
    Data {
        id: Id,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        packed: Option<Packed>,
    },
    End {
        id: Id,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },
    /// Who reads a stream has taken so many bytes.
    Taken {
        id: Id,
        bytes: usize,
    },
    /// Who reads a stream wants no more of it.
    Cancel {
        id: Id,
    },
    /// The page has been closed or loaded again. Only the window says this.
    Gone,
}

pub struct Frame {
    pub page: PageNumber,
    pub head: Head,
    pub body: Vec<u8>,
}
fn wrong(why: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, why)
}
/// Nothing at the end.
pub fn read(from: &mut impl Read) -> io::Result<Option<Frame>> {
    let mut lengths = [0; 12];
    match from.read_exact(&mut lengths) {
        Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(None),
        read => read?,
    }
    let [page, head, body] = [0, 4, 8].map(|at| {
        let mut number = [0; 4];
        number.copy_from_slice(&lengths[at..at + 4]);
        u32::from_le_bytes(number)
    });
    let mut all = vec![0; head as usize];
    from.read_exact(&mut all)?;
    let head = serde_json::from_slice(&all)?;
    let mut rest = Vec::with_capacity(body as usize);
    from.take(body.into()).read_to_end(&mut rest)?;
    Ok(Some(Frame {
        page,
        head,
        body: rest,
    }))
}
/// All pieces of the body, one after the other.
pub fn write(
    into: &mut impl Write,
    page: PageNumber,
    head: &Head,
    body: &[&[u8]],
) -> io::Result<()> {
    let head = serde_json::to_vec(head)?;
    let long = |length: usize| u32::try_from(length).map_err(|_| wrong("this is too long"));
    let mut first = Vec::with_capacity(12 + head.len());
    first.extend(page.to_le_bytes());
    first.extend(long(head.len())?.to_le_bytes());
    first.extend(long(body.iter().map(|part| part.len()).sum())?.to_le_bytes());
    first.extend(head);
    // A small one goes at once, so that the window wakes up once
    let small = body.iter().take_while(|part| part.len() < 4096).count();
    let (small, large) = body.split_at(small);
    for part in small {
        first.extend(*part);
    }
    into.write_all(&first)?;
    large.iter().try_for_each(|part| into.write_all(part))
}
