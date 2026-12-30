//! What the questions and their answers are made of.
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use wry::http::StatusCode;

use crate::app::launch::Begin;
use crate::files::{FileNumber, Files};
use crate::host::answer::{Answer, answer, failed};
use crate::host::mail::Handed;
use crate::names::{
    BackLink, Ending, EntryName, KindName, PageAddress, Said, Suggested, WindowName,
};
use crate::window::bounds::Wanted;

/// A file as the page knows it.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Given {
    number: FileNumber,
    name: String,
    is_folder: bool,
}

impl Given {
    pub fn new(files: &Files, path: &Path) -> Self {
        Self::by_path(files, path, false)
    }

    /// What lies in a folder is given as the folder was.
    pub fn inside(files: &Files, folder: FileNumber, path: &Path) -> Self {
        Self::by_path(files, path, files.is_for_reading(folder))
    }

    pub fn by_path(files: &Files, path: &Path, is_for_reading: bool) -> Self {
        let number = if is_for_reading {
            files.give_for_reading(path)
        } else {
            files.give(path)
        };
        Self::numbered(number, path)
    }

    fn numbered(number: FileNumber, path: &Path) -> Self {
        let name = path.file_name().unwrap_or_default();
        Self {
            number,
            name: name.to_string_lossy().into_owned(),
            is_folder: path.is_dir(),
        }
    }
}

/// What the app was opened with, as the page knows it.
#[derive(Clone, Serialize)]
pub struct Launched {
    /// The page that is to show it.
    pub target: String,
    pub files: Vec<Given>,
}

impl Launched {
    /// Lets the page touch the files.
    pub fn new(files: &Files, begin: Begin) -> Self {
        let given = begin.paths.iter().map(|path| Given::new(files, path));
        Self {
            target: begin.page,
            files: given.collect(),
        }
    }
}

/// A window of the app, as a page has it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listed {
    pub id: WindowName,
    pub title: String,
    pub is_own: bool,
}

/// What another window has sent. The page gets this in one line, and then what was sent as it is.
#[derive(Serialize)]
pub struct Arrived {
    number: u64,
    files: Vec<Given>,
    #[serde(skip)]
    text: String,
}

impl Arrived {
    /// Lets the page touch the files that came with it.
    pub fn new(files: &Files, handed: Handed) -> Self {
        let given = handed.files.iter().map(|handle| {
            let number = files.take_over(handle);
            Given::numbered(number, &handle.path)
        });
        Self {
            number: handed.number,
            files: given.collect(),
            text: handed.text,
        }
    }

    pub fn told(&self) -> Answer {
        match serde_json::to_vec(self) {
            Ok(mut body) => {
                body.push(b'\n');
                body.extend_from_slice(self.text.as_bytes());
                answer(StatusCode::OK, "text/plain; charset=utf-8", body)
            }
            Err(error) => failed(&error.into()),
        }
    }
}

#[derive(Deserialize)]
pub struct Kind {
    pub name: KindName,
    pub endings: Vec<Ending>,
}

#[derive(Deserialize)]
pub struct Choice {
    pub saves: bool,
    pub several: bool,
    /// A folder, and not files.
    #[serde(default)]
    pub folder: bool,
    pub name: Suggested,
    pub kinds: Vec<Kind>,
    /// What a test has chosen already (`test` in `about.rs`). Any other app shows the dialog all the same.
    pub chosen: Option<Vec<PathBuf>>,
}

#[derive(Deserialize)]
pub struct Saying {
    pub text: Said,
    /// Whether there is a choice.
    pub asks: bool,
}

/// Something in a folder that the page was given.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Inside {
    pub name: EntryName,
    #[serde(default)]
    pub is_folder: bool,
    /// Made when it is not there.
    #[serde(default)]
    pub create: bool,
    /// A folder with all that is in it.
    #[serde(default)]
    pub recursive: bool,
}

#[derive(Deserialize)]
pub struct Login {
    pub wanted: bool,
    pub hidden: bool,
}

/// A part of a file. Nothing for its length is to the end.
#[derive(Clone, Copy, Default, Deserialize)]
pub struct Range {
    pub from: u64,
    pub length: Option<u64>,
}

/// Another window for a page of the app, and what that page is to have.
#[derive(Deserialize)]
pub struct Opening {
    pub address: PageAddress,
    #[serde(default)]
    pub place: Wanted,
    /// Those that are in what is sent. The other page may touch them from then on.
    #[serde(default)]
    pub files: Vec<FileNumber>,
}

/// As the web view of Windows would say it of a link: a page of the app gets a window, and the browser opens all others.
#[derive(Deserialize)]
pub struct Visit {
    pub address: PageAddress,
    #[serde(default)]
    pub place: Wanted,
}

#[derive(Deserialize)]
pub struct SignIn {
    pub address: PageAddress,
    pub back: BackLink,
}

#[derive(Deserialize)]
pub struct Sending {
    pub to: WindowName,
    #[serde(default)]
    pub files: Vec<FileNumber>,
}
