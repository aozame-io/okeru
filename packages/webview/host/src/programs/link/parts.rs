//! What goes over the line, as bytes: a length, a head and what it is about.
use std::io;
use std::io::Error;

use serde::{Deserialize, Serialize};

use super::LinkNumber;
use crate::files::{FileNumber, Files};

/// Before the head: the page, and the lengths of the head and the body.
pub(super) const FIRST: usize = 12;
/// No head is longer. It has no values in it, but the text of a mistake.
pub(super) const LONGEST_HEAD: usize = 16 * 1024 * 1024;
type Id = u32;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "lowercase", deny_unknown_fields)]
enum Part<F> {
    Bytes(usize),
    Long {
        stream: Id,
        size: usize,
    },
    Stream(Id),
    /// From the page the number of one that it was given, and to the helper where that is.
    File(F),
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Packed<F> {
    json: usize,
    mark: String,
    #[serde(default = "Vec::new")]
    parts: Vec<Part<F>>,
}

/// Only what a page may say. That it is gone, the window says.
#[derive(Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
enum Head<F> {
    Call {
        id: Id,
        name: String,
        packed: Packed<F>,
    },
    Answer {
        id: Id,
        packed: Packed<F>,
    },
    Fail {
        id: Id,
        error: String,
    },
    Stop {
        id: Id,
    },
    Data {
        id: Id,
        #[serde(default = "nothing", skip_serializing_if = "Option::is_none")]
        packed: Option<Packed<F>>,
    },
    End {
        id: Id,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },
    Taken {
        id: Id,
        bytes: usize,
    },
    Cancel {
        id: Id,
    },
}

fn nothing<T>() -> Option<T> {
    None
}

impl Packed<FileNumber> {
    fn found(self, files: &Files) -> io::Result<Packed<String>> {
        let parts = self.parts.into_iter().map(|part| {
            Ok(match part {
                Part::Bytes(size) => Part::Bytes(size),
                Part::Long { stream, size } => Part::Long { stream, size },
                Part::Stream(id) => Part::Stream(id),
                Part::File(number) => Part::File(files.usual_path(number)?),
            })
        });
        Ok(Packed {
            json: self.json,
            mark: self.mark,
            parts: parts.collect::<io::Result<_>>()?,
        })
    }
}

impl Head<FileNumber> {
    /// The person has chosen these files, or the maker of the app has said that the page may use them.
    fn found(self, files: &Files) -> io::Result<Head<String>> {
        Ok(match self {
            Self::Call { id, name, packed } => Head::Call {
                id,
                name,
                packed: packed.found(files)?,
            },
            Self::Answer { id, packed } => Head::Answer {
                id,
                packed: packed.found(files)?,
            },
            Self::Data { id, packed } => Head::Data {
                id,
                packed: packed.map(|packed| packed.found(files)).transpose()?,
            },
            Self::Fail { id, error } => Head::Fail { id, error },
            Self::Stop { id } => Head::Stop { id },
            Self::End { id, error } => Head::End { id, error },
            Self::Taken { id, bytes } => Head::Taken { id, bytes },
            Self::Cancel { id } => Head::Cancel { id },
        })
    }
}

/// The page, and the lengths of what follows.
pub(super) fn first(frame: &[u8]) -> Option<(u32, usize, usize)> {
    let number = |at: usize| {
        let bytes = frame.get(at..at + 4)?;
        Some(u32::from_le_bytes(bytes.try_into().ok()?))
    };
    let length = |at| usize::try_from(number(at)?).ok();
    Some((number(0)?, length(4)?, length(8)?))
}

pub(super) fn framed(link: LinkNumber, head: &impl Serialize, body: &[u8]) -> io::Result<Vec<u8>> {
    let head = serde_json::to_vec(head)?;
    let long = |length: usize| u32::try_from(length).map_err(Error::other);
    let mut frame = Vec::with_capacity(FIRST + head.len() + body.len());
    frame.extend(link.0.to_le_bytes());
    frame.extend(long(head.len())?.to_le_bytes());
    frame.extend(long(body.len())?.to_le_bytes());
    frame.extend(head);
    frame.extend(body);
    Ok(frame)
}

/// A frame of the page as the helper gets it. Nothing of what the page has written stays but what a page may say.
pub fn checked(link: LinkNumber, frame: &[u8], files: &Files) -> io::Result<Vec<u8>> {
    let wrong = |why: &str| Error::new(io::ErrorKind::InvalidInput, why.to_owned());
    let (_, head, body) = first(frame).ok_or_else(|| wrong("this is no frame"))?;
    let rest = frame
        .get(FIRST..)
        .ok_or_else(|| wrong("this is no frame"))?;
    if head.checked_add(body) != Some(rest.len()) {
        return Err(wrong("the frame is not as long as it says"));
    }
    let (head, body) = rest.split_at(head);
    let head: Head<FileNumber> =
        serde_json::from_slice(head).map_err(|error| wrong(&error.to_string()))?;
    framed(link, &head.found(files)?, body)
}
