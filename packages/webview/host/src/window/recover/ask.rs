//! What the person is asked when nothing else has helped.
use std::error::Error;

use tao::window::WindowId;

use super::health::{Health, Why};
use crate::window::{App, News, system};

/// A question, and what its two buttons say.
type Words = [&'static str; 3];
pub(super) struct Questions {
    pub(super) frozen: Words,
    gone: Words,
}
/// The simple questions of Windows have only their own buttons, Yes and No, so there the text has to say what they do.
#[cfg(windows)]
pub(super) fn questions(language: &str) -> Questions {
    let texts = match language.get(..2) {
        Some("ja") => [
            "アプリが応答していません。このまま待ちますか？\n\n「いいえ」を選ぶと再読み込みします。保存していない変更は失われます。",
            "アプリが何度も停止したため、再読み込みを中止しました。もう一度開きますか？\n\n「いいえ」を選ぶとウィンドウを閉じます。",
        ],
        Some("zh") => [
            "应用没有响应。要继续等待吗？\n\n选择“否”将重新加载，未保存的更改将会丢失。",
            "应用多次停止运行，已不再重新加载。要重新打开吗？\n\n选择“否”将关闭窗口。",
        ],
        _ => [
            "The app is not responding. Do you want to wait?\n\nIf you choose No, it is reloaded, and changes that are not saved will be lost.",
            "The app has stopped several times, so it was not reloaded. Do you want to open it again?\n\nIf you choose No, the window closes.",
        ],
    };
    let [frozen, gone] = texts.map(|text| [text, "", ""]);
    Questions { frozen, gone }
}
#[cfg(not(windows))]
pub(super) fn questions(language: &str) -> Questions {
    let [frozen, gone] = match language.get(..2) {
        Some("ja") => [
            [
                "アプリが応答していません。再読み込みすると、保存していない変更は失われます。",
                "待つ",
                "再読み込み",
            ],
            [
                "アプリが何度も停止したため、再読み込みを中止しました。",
                "もう一度開く",
                "閉じる",
            ],
        ],
        Some("zh") => [
            [
                "应用没有响应。重新加载后，未保存的更改将会丢失。",
                "等待",
                "重新加载",
            ],
            ["应用多次停止运行，已不再重新加载。", "重新打开", "关闭"],
        ],
        _ => [
            [
                "The app is not responding. If you reload it, changes that are not saved will be lost.",
                "Wait",
                "Reload",
            ],
            [
                "The app has stopped several times, so it was not reloaded.",
                "Open Again",
                "Close",
            ],
        ],
    };
    Questions { frozen, gone }
}

impl App {
    pub(super) fn ask_to_open_again(&mut self, id: WindowId) {
        // The question stands in the window
        self.show(id);
        let Some(shown) = self.windows.get(&id) else {
            return;
        };
        let [text, open, close] = questions(&self.language).gone;
        let said = system::ask(&shown.window, &self.name, text, [open, close]);
        let news = self.news.clone();
        system::wait(said, move |said| {
            let _ = news.send_event(if said == Some(true) {
                News::OpenAgain(id)
            } else {
                News::Close(id)
            });
        });
    }
    pub(super) fn open_again(&mut self, id: WindowId) -> Result<(), Box<dyn Error>> {
        if let Some(shown) = self.windows.get_mut(&id) {
            shown.health = Health::default();
        }
        self.renew(id, Why::Crashed)
    }
}
