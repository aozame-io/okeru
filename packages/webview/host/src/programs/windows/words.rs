//! What Windows wants to have as one line of letters.
use std::collections::BTreeMap;
use std::ffi::{OsStr, OsString};
use std::io;
use std::io::Error;
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};

/// Such as `npm`, which is a `npm.cmd`. Windows itself looks only for `.exe`. Nothing in the folder of the command is taken by its bare
/// name, unlike in a console: it may be a folder that somebody else has filled.
pub(super) fn found(program: &OsStr) -> io::Result<PathBuf> {
    let missing = || {
        let text = format!("there is no program {}", program.display());
        Error::new(io::ErrorKind::NotFound, text)
    };
    let path = Path::new(program);
    let with_ending = |path: PathBuf| {
        let endings = ["", ".exe", ".cmd", ".bat", ".com"];
        endings.iter().find_map(|ending| {
            // Without an ending it is no program for Windows, but such as the script of npm for other systems
            if ending.is_empty() && path.extension().is_none() {
                return None;
            }
            let mut whole = path.clone().into_os_string();
            whole.push(ending);
            let whole = PathBuf::from(whole);
            whole.is_file().then_some(whole)
        })
    };
    if path.is_absolute() {
        return with_ending(path.to_owned()).ok_or_else(missing);
    }
    let all = std::env::var_os("PATH").unwrap_or_default();
    std::env::split_paths(&all)
        .filter(|folder| folder.is_absolute())
        .find_map(|folder| with_ending(folder.join(path)))
        .ok_or_else(missing)
}

pub(super) fn wide(text: &OsStr) -> io::Result<Vec<u16>> {
    let mut all: Vec<u16> = text.encode_wide().collect();
    if all.contains(&0) {
        return Err(Error::new(
            io::ErrorKind::InvalidInput,
            "a text with a zero in it",
        ));
    }
    all.push(0);
    Ok(all)
}
/// As a program takes its line apart again (`CommandLineToArgvW`).
pub(super) fn quoted(part: &str) -> String {
    if !part.is_empty() && !part.contains([' ', '\t', '\n', '\u{b}', '"']) {
        return part.to_owned();
    }
    let mut all = String::from('"');
    let mut slashes = 0;
    for letter in part.chars() {
        if letter == '\\' {
            slashes += 1;
        } else {
            if letter == '"' {
                // Those before it are doubled, and one more is for itself
                all.extend(std::iter::repeat_n('\\', slashes + 1));
            }
            slashes = 0;
        }
        all.push(letter);
    }
    all.extend(std::iter::repeat_n('\\', slashes));
    all.push('"');
    all
}
/// What the program finds around it, as Windows wants it: `A=1\0B=2\0\0`, in order, and with names that are the same in any case.
pub(super) fn around(more: &[(String, String)]) -> io::Result<Vec<u16>> {
    let own = std::env::vars_os();
    let more = more.iter().map(|(name, value)| (name.into(), value.into()));
    let all: BTreeMap<OsString, (OsString, OsString)> = own
        .chain(more)
        .map(|(name, value)| (name.to_ascii_uppercase(), (name, value)))
        .collect();
    let mut block = vec![];
    for (name, value) in all.into_values() {
        let mut line = name;
        line.push("=");
        line.push(value);
        block.extend(wide(&line)?);
    }
    block.push(0);
    Ok(block)
}
