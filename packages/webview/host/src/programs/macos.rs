//! An app that is opened from the Dock knows neither the programs that the person has installed nor their language.
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::sync::mpsc::channel;
use std::time::Duration;

const MARK: &str = "okeru-path";
/// The files of a shell may wait for something that never comes.
const LONGEST: Duration = Duration::from_secs(5);

/// What the shell of the person says after its files were read, as in a terminal. They may write something themselves.
fn path() -> Option<String> {
    let shell = std::env::var_os("SHELL").unwrap_or_else(|| "/bin/zsh".into());
    let mut child = Command::new(shell)
        .args([
            "-ilc",
            &format!("/bin/echo {MARK}; /usr/bin/printenv PATH; /bin/echo {MARK}"),
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let output = child.stdout.take()?;
    let (give, take) = channel();
    std::thread::spawn(move || give.send(std::io::read_to_string(output)));
    let said = take.recv_timeout(LONGEST);
    let _ = child.kill();
    let _ = child.wait();
    let said = said.ok()?.ok()?;
    let path = said.split(MARK).nth(1)?.trim();
    path.contains('/').then(|| path.to_owned())
}
fn language() -> String {
    let own = sys_locale::get_locale().unwrap_or_default();
    let mut parts = own.split(['-', '_']);
    let (language, land) = (parts.next(), parts.next_back());
    let own = format!(
        "{}_{}.UTF-8",
        language.unwrap_or_default(),
        land.unwrap_or_default()
    );
    // Such as English in Japan, which it does not have
    if std::path::Path::new("/usr/share/locale")
        .join(&own)
        .is_dir()
    {
        own
    } else {
        "en_US.UTF-8".into()
    }
}
pub fn add(env: &mut Vec<(String, String)>) {
    static PATH: OnceLock<Option<String>> = OnceLock::new();
    if let Some(path) = PATH.get_or_init(path) {
        env.push(("PATH".into(), path.clone()));
    }
    if ["LC_ALL", "LC_CTYPE", "LANG"]
        .iter()
        .all(|name| std::env::var_os(name).is_none())
    {
        env.push(("LANG".into(), language()));
    }
}
