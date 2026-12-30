//! Text from outside. Each kind has a name of its own, so that the id of an app cannot be passed where its name is wanted, and limits,
//! so that nothing of any length gets in. What is wrong is refused where it comes in, and nobody looks at it again after that.
use serde::{Deserialize, Serialize};
use std::path::{Component, Path};

type Fits = fn(&str) -> Result<(), &'static str>;

fn checked(text: String, least: usize, most: usize, fits: Fits) -> Result<String, String> {
    let length = text.chars().count();
    if length < least || length > most {
        return Err(format!(
            "it has {length} letters, and has to have {least} to {most}"
        ));
    }
    fits(&text)?;
    Ok(text)
}
/// For the systems, that is the end of a text.
fn no_zero(text: &str) -> Result<(), &'static str> {
    (!text.contains('\0'))
        .then_some(())
        .ok_or("it has a zero in it")
}
fn is_hex(text: &str) -> Result<(), &'static str> {
    let fits = text.bytes().all(|letter| letter.is_ascii_hexdigit());
    fits.then_some(())
        .ok_or("it has other letters than 0 to 9 and a to f")
}
/// `Name: 1..=10`, and what else has to be so.
macro_rules! named {
    ($($(#[$about:meta])* $name:ident: $least:literal..=$most:literal, $fits:expr;)*) => {$(
        $(#[$about])*
        #[derive(Clone, Debug, Default, Deserialize, Eq, Hash, PartialEq)]
        #[serde(try_from = "String")]
        pub struct $name(String);
        impl TryFrom<String> for $name {
            type Error = String;
            fn try_from(text: String) -> Result<Self, String> {
                checked(text, $least, $most, $fits).map(Self)
            }
        }
        impl AsRef<str> for $name {
            fn as_ref(&self) -> &str {
                &self.0
            }
        }
    )*};
}
named! {
    /// What the app is called among all apps. The folder with what it stores has this name. `src/model/names.ts` has the same rule, and
    /// a test puts some letters behind it.
    AppId: 1..=255, |id| {
        let is_part = |part: &str| {
            !part.is_empty() && part.bytes().all(|letter| letter.is_ascii_alphanumeric() || letter == b'-')
        };
        let fits = id.contains('.') && id.split('.').all(is_part);
        fits.then_some(()).ok_or("the id is to be like io.example.app")
    };
    /// What people call it.
    AppName: 1..=1000, |_| Ok(());
    /// Something right in a folder, and never a way out of it.
    EntryName: 0..=1000, |name| {
        let mut parts = Path::new(name).components();
        let is_name = matches!((parts.next(), parts.next()), (Some(Component::Normal(part)), None) if part == name);
        // On Windows a name with a colon is a part of a file that nobody sees
        let fits = is_name && !(cfg!(windows) && name.contains(':'));
        fits.then_some(()).ok_or("not a name")
    };
    /// Where something is on the disk. `disk/reach.rs` looks whether the page may go there.
    DiskPath: 1..=32_000, |path| (!path.contains('\0')).then_some(()).ok_or("a path cannot have a zero in it");
    /// What a new file is called, before the person has said it. The dialog of the system looks at it.
    Suggested: 0..=1000, |_| Ok(());
    /// What a kind of files is called.
    KindName: 0..=1000, |_| Ok(());
    /// How the names of files end, without the dot.
    Ending: 0..=100, |_| Ok(());
    /// What `alert` and `confirm` say.
    Said: 0..=1_000_000, |_| Ok(());
    /// What the page knows a line of a menu or a key by. One that begins with a space would be read as what the window does itself.
    ItemId: 0..=1000, |id| (!id.starts_with(' ')).then_some(()).ok_or("an id cannot begin with a space");
    /// What a line of a menu says, or the picture beside the clock.
    Label: 0..=10_000, |_| Ok(());
    /// Why the person is asked who they are. A Mac ends an app that says nothing.
    Reason: 1..=1000, |_| Ok(());
    /// The same for a secret. It lies beside the secret, for which there is little room.
    Prompt: 1..=100, |_| Ok(());
    /// Such as `CmdOrCtrl+N`.
    Keys: 0..=1000, |_| Ok(());
    /// What a page calls itself by, so that the window knows when another one has come.
    PageWord: 1..=100, |_| Ok(());
    /// A program: its name, or where it is.
    ToRun: 1..=32_767, no_zero;
    /// What a program is told, or what a variable has in it.
    Argument: 0..=1_000_000, no_zero;
    /// A line for the shell.
    ShellText: 1..=1_000_000, no_zero;
    VariableName: 1..=32_767, |name| {
        no_zero(name)?;
        (!name.contains('=')).then_some(()).ok_or("the name of a variable cannot have a = in it")
    };
    /// What is pasted into another app.
    Pasted: 1..=10_000_000, |_| Ok(());
    /// `#d92d20`, as the web writes it.
    Color: 7..=7, |color| {
        let is_one = color.strip_prefix('#').is_some_and(|dots| dots.bytes().all(|dot| dot.is_ascii_hexdigit()));
        is_one.then_some(()).ok_or("a color is to be like #d92d20")
    };
    /// Why the app wants what the person is to allow.
    GuideText: 0..=300, |_| Ok(());
    /// Where a page of the app is, beginning at the first one. It cannot lead to another site.
    Place: 1..=10_000, |place| place.starts_with('/').then_some(()).ok_or("it has to begin with /");
    /// What the links of the app begin with, such as `notes`.
    Scheme: 2..=100, |_| Ok(());
    /// What the app knows a secret by.
    SecretName: 1..=255, |name| (!name.contains('\0')).then_some(()).ok_or("a name cannot have this letter");
    /// A kind of things on the network, such as `_ipp._tcp`. `src/model/names.ts` has the same rule.
    ServiceType: 7..=21, |service| {
        let name = service.strip_prefix('_').and_then(|rest| {
            rest.strip_suffix("._tcp").or_else(|| rest.strip_suffix("._udp"))
        });
        let fits = name.is_some_and(|name| {
            name.bytes().any(|letter| letter.is_ascii_lowercase())
                && name.split('-').all(|part| {
                    !part.is_empty()
                        && part.bytes().all(|letter| letter.is_ascii_lowercase() || letter.is_ascii_digit())
                })
        });
        fits.then_some(()).ok_or("a service is called like _ipp._tcp")
    };
    /// What opens the app in a terminal.
    CommandName: 1..=50, |name| {
        let is_plain = |letter: u8| letter.is_ascii_lowercase() || letter.is_ascii_digit() || letter == b'-';
        let fits = !name.starts_with('-') && name.bytes().all(is_plain);
        fits.then_some(()).ok_or("a command is to be like notes")
    };
    /// What one window sends another, as JSON. A tab may hold a whole document.
    Sent: 1..=100_000_000, |_| Ok(());
    /// Why a page could not take it.
    Failure: 0..=10_000, |_| Ok(());
    /// What the page says of an error that nobody has caught.
    PageError: 1..=20_000, |_| Ok(());
    /// What the page wants of the helper.
    HelpName: 1..=1000, |_| Ok(());
    /// Of a file in the page.
    PageAddress: 0..=10_000, |_| Ok(());
    /// Such as `1.2.3`. Which one is newer is looked at where that matters.
    AppVersion: 1..=100, |_| Ok(());
    /// The folder on a server that newer versions are in, without a slash at the end.
    UpdateFolder: 1..=2000, |address| {
        let fits = address.starts_with("https://") && !address.contains(char::is_whitespace);
        fits.then_some(()).ok_or("newer versions only come over https")
    };
    /// A file in that folder, which has the same name on this computer. No server changes these letters.
    UpdateFile: 1..=250, |name| {
        let is_plain = |letter: u8| letter.is_ascii_alphanumeric() || matches!(letter, b'.' | b'_' | b'-');
        let fits = name.bytes().all(is_plain) && name.starts_with(|letter: char| letter.is_ascii_alphanumeric());
        fits.then_some(()).ok_or("not the name of a file")
    };
    /// 32 bytes of Ed25519.
    PublicKey: 64..=64, is_hex;
    /// 64 bytes of Ed25519.
    Signature: 128..=128, is_hex;
}
#[cfg(target_os = "macos")]
named! {
    /// What the page knows a notification by.
    NoticeId: 1..=100_000, |_| Ok(());
    /// What a notification says.
    NoticeText: 0..=100_000, |_| Ok(());
}
impl AppId {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// What the web view of a window is called where requests come in, and the window in what the system tells of its menus.
#[derive(Clone, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(try_from = "String", into = "String")]
pub struct WindowName(String);
impl From<tao::window::WindowId> for WindowName {
    fn from(id: tao::window::WindowId) -> Self {
        Self(format!("{id:?}"))
    }
}
impl TryFrom<String> for WindowName {
    type Error = String;
    /// As a page has it from the list of the windows.
    fn try_from(name: String) -> Result<Self, String> {
        checked(name, 1, 1000, |_| Ok(())).map(Self)
    }
}
impl WindowName {
    /// As the system gives it back.
    pub fn given(name: &str) -> Self {
        Self(name.to_owned())
    }
}
impl From<WindowName> for String {
    fn from(name: WindowName) -> Self {
        name.0
    }
}
impl AsRef<str> for WindowName {
    fn as_ref(&self) -> &str {
        &self.0
    }
}
impl std::fmt::Display for WindowName {
    fn fmt(&self, into: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        into.write_str(&self.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_id_is_no_way_to_another_folder() {
        let is_id = |id: &str| AppId::try_from(id.to_owned()).is_ok();
        assert!(is_id("io.example.app") && is_id("io.example.App-2.test-0a1b"));
        for wrong in ["", "app", "../app", "a..b", ".a", "a.", "a/b.c", "a.b\n"] {
            assert!(!is_id(wrong), "{wrong}");
        }
        assert!(!is_id(&format!("a.{}", "b".repeat(300))));
    }

    #[test]
    fn a_service_has_a_name_and_a_way() {
        let is_service = |name: &str| ServiceType::try_from(name.to_owned()).is_ok();
        assert!(
            is_service("_ipp._tcp") && is_service("_sleep-proxy._udp") && is_service("_a1._tcp")
        );
        for wrong in [
            "ipp",
            "_ipp",
            "_IPP._tcp",
            "_-a._tcp",
            "_a--b._tcp",
            "_123._tcp",
            "_a._tcp.local",
            "_services._dns-sd._udp",
            "_abcdefghijklmnop._tcp",
        ] {
            assert!(!is_service(wrong), "{wrong}");
        }
    }

    #[test]
    fn a_name_is_of_something_right_in_the_folder() {
        let is_name = |name: &str| EntryName::try_from(name.to_owned()).is_ok();
        assert!(is_name("a.txt") && is_name("メモ") && is_name("..a"));
        for wrong in ["", ".", "..", "../a", "a/b", "/etc", "a.txt/"] {
            assert!(!is_name(wrong), "{wrong}");
        }
    }
}
