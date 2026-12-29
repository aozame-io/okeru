//! The program of whoever makes the app, which its page may talk to. There is only this one, it lies beside the window under a name that is
//! made of the window's own, and it gets no arguments: the page can say what it wants of it, and not what runs.
//!
//! It begins when the page needs it first, and stays. Each question is a line of JSON on its standard input, and each answer a line on its
//! standard output, in any order. When the app ends, its input does too.
use crate::about::About;
use crate::files::{FileNumber, Files};
use crate::names::HelpName;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::env::consts::EXE_SUFFIX;
use std::fmt::Write as _;
use std::io::{self, BufRead, BufReader, Error, Write};
use std::path::PathBuf;
use std::process::{ChildStdin, Command, Stdio};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;

/// What the page wants. The files are those that the person has given to it.
#[derive(Deserialize)]
pub struct Help {
    name: HelpName,
    #[serde(default)]
    value: Value,
    files: Vec<FileNumber>,
}
impl Help {
    /// The page never writes a path itself. The person has chosen these, or the maker of the app has said that the page may use them
    /// (`files`). What the page may only read is not kept from the helper: that is a program of the maker, and can do what the app can.
    pub fn with_paths(self, files: &Files) -> io::Result<Question> {
        let path = |number: &FileNumber| {
            let path = files.path(*number)?.into_os_string().into_string();
            path.map(usual)
                .map_err(|_| Error::other("the name of the file is no text"))
        };
        Ok(Question {
            id: 0,
            name: self.name.as_ref().to_owned(),
            files: self.files.iter().map(path).collect::<Result<_, _>>()?,
            value: self.value,
        })
    }
}
/// Windows writes a path that it has looked up as `\\?\C:\a.txt`, which many programs do not take. Only a long one needs it.
fn usual(path: String) -> String {
    const LONGEST: usize = 259;
    let short = match path.strip_prefix(r"\\?\") {
        Some(rest) if rest.as_bytes().get(1) == Some(&b':') => rest.to_owned(),
        Some(rest) => match rest.strip_prefix(r"UNC\") {
            Some(rest) => format!(r"\\{rest}"),
            None => return path,
        },
        None => return path,
    };
    if short.encode_utf16().count() > LONGEST {
        path
    } else {
        short
    }
}
/// As the helper reads it.
#[derive(Serialize)]
pub struct Question {
    id: u64,
    name: String,
    value: Value,
    files: Vec<String>,
}
impl Question {
    /// Only in ASCII, with all else as `\u3042`. Some take more than `\n` for the end of a line, such as readline of Node U+2028, and the page
    /// could then write a question of its own, with files that nobody has chosen. Others read what comes in the letters of an old Windows.
    fn line(&self) -> io::Result<String> {
        let mut line = String::new();
        for letter in serde_json::to_string(self)?.chars() {
            if letter.is_ascii() {
                line.push(letter);
            } else {
                for unit in letter.encode_utf16(&mut [0; 2]) {
                    // A String takes all that is written to it
                    let _ = write!(line, "\\u{unit:04x}");
                }
            }
        }
        line.push('\n');
        Ok(line)
    }
}
/// As the helper writes it.
#[derive(Deserialize)]
struct Answer {
    id: u64,
    #[serde(flatten)]
    said: Said,
}
#[derive(Debug, Deserialize, PartialEq, Serialize)]
pub struct Said {
    #[serde(default)]
    value: Value,
    /// Why it could not, for the page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

type Then = Box<dyn FnOnce(io::Result<Said>) + Send>;
/// Those who wait for an answer. Nothing once the helper has ended.
type Waiting = Arc<Mutex<Option<HashMap<u64, Then>>>>;

fn locked<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(PoisonError::into_inner)
}

struct Running {
    last: u64,
    lines: Sender<String>,
    waiting: Waiting,
}
pub struct Helper {
    path: PathBuf,
    running: Mutex<Option<Running>>,
}
impl Helper {
    pub fn of(about: &About) -> io::Result<Option<Self>> {
        if !about.helper {
            return Ok(None);
        }
        // `helperOf` in `src/about.ts` gives it the same name
        let own = std::env::current_exe()?.canonicalize()?;
        let mut name = own.file_stem().unwrap_or_default().to_owned();
        name.push("-helper");
        name.push(EXE_SUFFIX);
        Ok(Some(Self::at(own.with_file_name(name))))
    }
    fn at(path: PathBuf) -> Self {
        Self {
            path,
            running: Mutex::new(None),
        }
    }
    /// `then` gets the answer, on another thread. One that has ended begins again.
    pub fn ask(&self, question: Question, then: impl FnOnce(io::Result<Said>) + Send + 'static) {
        if let Err((error, then)) = self.send(question, Box::new(then)) {
            then(Err(error));
        }
    }
    fn send(&self, mut question: Question, then: Then) -> Result<(), (Error, Then)> {
        let mut running = locked(&self.running);
        if running
            .as_ref()
            .is_none_or(|one| locked(&one.waiting).is_none())
        {
            *running = match Running::begin(&self.path) {
                Ok(one) => Some(one),
                Err(error) => {
                    let text = format!("the helper of the app does not open: {error}");
                    return Err((Error::other(text), then));
                }
            };
        }
        let Some(one) = running.as_mut() else {
            return Err((ended(), then));
        };
        one.last += 1;
        question.id = one.last;
        let line = match question.line() {
            Ok(line) => line,
            Err(error) => return Err((error, then)),
        };
        match locked(&one.waiting).as_mut() {
            Some(waiting) => waiting.insert(question.id, then),
            None => return Err((ended(), then)),
        };
        // When nobody takes it any more, whoever saw that has told those who wait
        let _ = one.lines.send(line);
        Ok(())
    }
}
fn ended() -> Error {
    Error::other("the helper of the app has ended")
}
/// No answer will come any more.
fn end(waiting: &Waiting) {
    let all = locked(waiting).take();
    for then in all.into_iter().flat_map(HashMap::into_values) {
        then(Err(ended()));
    }
}

impl Running {
    fn begin(path: &PathBuf) -> io::Result<Self> {
        let mut command = Command::new(path);
        // What it writes there is for whoever makes the app
        command.stdin(Stdio::piped()).stdout(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        let mut child = command.spawn()?;
        let (Some(input), Some(output)) = (child.stdin.take(), child.stdout.take()) else {
            return Err(ended());
        };
        let waiting: Waiting = Arc::new(Mutex::new(Some(HashMap::new())));
        let (lines, taken) = channel();
        // On a thread of its own: one that does not read must not hold up those who ask
        let told = waiting.clone();
        thread::spawn(move || {
            if write_all(&taken, input).is_err() {
                end(&told);
            }
        });
        let told = waiting.clone();
        thread::spawn(move || {
            read_all(BufReader::new(output), &told);
            end(&told);
            let _ = child.wait();
        });
        Ok(Self {
            last: 0,
            lines,
            waiting,
        })
    }
}
/// Its input ends with this, and by that it knows that it is to end.
fn write_all(lines: &Receiver<String>, mut into: ChildStdin) -> io::Result<()> {
    for line in lines {
        into.write_all(line.as_bytes())?;
        into.flush()?;
    }
    Ok(())
}
fn read_all(from: impl BufRead, waiting: &Waiting) {
    for line in from.split(b'\n').map_while(Result::ok) {
        let answer = serde_json::from_slice::<Answer>(&line).ok();
        let found = answer.and_then(|Answer { id, said }| {
            let then = locked(waiting).as_mut()?.remove(&id)?;
            Some((then, said))
        });
        match found {
            Some((then, said)) => then(Ok(said)),
            // Such as what one writes to find a mistake
            None => eprintln!("okeru-webview: helper: {}", String::from_utf8_lossy(&line)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn help(name: &str, value: &Value, files: &[usize]) -> Help {
        serde_json::from_value(json!({ "name": name, "value": value, "files": files })).unwrap()
    }

    #[test]
    fn a_question_is_one_line_with_only_the_files_that_were_given() {
        let files = Files::default();
        let path = std::env::temp_dir().canonicalize().unwrap();
        files.give(&path);
        let value = json!({ "text": "a\n{\"id\":9,\"files\":[\"/etc/passwd\"]}\n\u{2028}牛🥛" });
        let question = help("a\nb", &value, &[0]).with_paths(&files).unwrap();
        let line = question.line().unwrap();
        assert!(line.is_ascii() && line.ends_with('\n'), "{line}");
        assert_eq!(line.matches('\n').count(), 1, "{line}");
        let read: Value = serde_json::from_str(&line).unwrap();
        let path = usual(path.into_os_string().into_string().unwrap());
        assert_eq!(read["files"], json!([path]));
        assert_eq!(read["value"], value);
        let denied = help("a", &Value::Null, &[1]).with_paths(&files).err();
        assert_eq!(denied.unwrap().kind(), io::ErrorKind::PermissionDenied);
    }

    #[test]
    fn a_path_is_as_people_write_it() {
        let long = format!(r"\\?\C:\{}", "a".repeat(300));
        for (path, wanted) in [
            (r"\\?\C:\a b.txt", r"C:\a b.txt"),
            (r"\\?\UNC\server\a", r"\\server\a"),
            (r"\\?\Volume{1}\a", r"\\?\Volume{1}\a"),
            ("/home/me/a.txt", "/home/me/a.txt"),
            (&long, &long),
        ] {
            assert_eq!(usual(path.to_owned()), wanted);
        }
    }

    #[test]
    fn answers_come_in_any_order_and_all_else_is_passed_over() {
        let (give, take) = channel();
        let then = |id: u64| -> (u64, Then) {
            let give = give.clone();
            (
                id,
                Box::new(move |said| give.send((id, said.ok())).unwrap()),
            )
        };
        let waiting: Waiting = Arc::new(Mutex::new(Some([1, 2, 3].map(then).into())));
        let said = "{\"id\":2,\"value\":[1]}\nhello\n{\"id\":7}\n\n{\"id\":2}\r\n{\"id\":1,\"error\":\"no\"}\r\n";
        read_all(said.as_bytes(), &waiting);
        end(&waiting);
        assert!(locked(&waiting).is_none());
        let said = |value, error: Option<&str>| Said {
            value,
            error: error.map(Into::into),
        };
        assert_eq!(take.recv().unwrap(), (2, Some(said(json!([1]), None))));
        assert_eq!(
            take.recv().unwrap(),
            (1, Some(said(Value::Null, Some("no"))))
        );
        assert_eq!(take.recv().unwrap(), (3, None));
    }

    #[test]
    fn one_that_is_not_there_is_an_error() {
        let helper = Helper::at("/nowhere/helper".into());
        let (give, take) = channel();
        let question = help("a", &Value::Null, &[]).with_paths(&Files::default());
        helper.ask(question.unwrap(), move |said| give.send(said).unwrap());
        let error = take.recv().unwrap().unwrap_err().to_string();
        assert!(error.contains("does not open"), "{error}");
    }

    /// Answers each line with the same number, and ends after the second one.
    #[cfg(unix)]
    #[test]
    fn it_stays_and_begins_again_once_it_has_ended() {
        use std::os::unix::fs::PermissionsExt;
        let path = std::env::temp_dir().join(format!("okeru-helper-{}", std::process::id()));
        std::fs::write(
            &path,
            "#!/bin/sh\nread -r a; echo '{\"id\":1,\"value\":'$$'}'; read -r a; echo '{\"id\":2,\"value\":'$$'}'; read -r a\n",
        )
        .unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        let helper = Helper::at(path.clone());
        let ask = || {
            let (give, take) = channel();
            let question = help("a", &Value::Null, &[]).with_paths(&Files::default());
            helper.ask(question.unwrap(), move |said| give.send(said).unwrap());
            take.recv().unwrap()
        };
        let (first, second) = (ask().unwrap(), ask().unwrap());
        assert_eq!(first, second);
        // It ends in place of the third answer, and whoever waits is told
        assert_eq!(ask().unwrap_err().to_string(), ended().to_string());
        assert_ne!(ask().unwrap(), first);
        std::fs::remove_file(path).unwrap();
    }
}
