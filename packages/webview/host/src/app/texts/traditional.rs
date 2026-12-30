//! In Chinese as it is written in Taiwan, Hong Kong and Macao.
use super::Text;

pub(super) const fn text(text: Text) -> &'static str {
    match text {
        Text::AddApp => {
            "1. 按一下＋，加入「{app}」\n2. 選擇允許的 App 範圍\n3. 閱讀確認內容後繼續，並輸入 Mac 的密碼"
        }
        Text::AlreadyOpen => "此應用程式的另一個版本正在執行。請先關閉，然後再次開啟。",
        Text::Cancel => "取消",
        Text::Changed => {
            "「{file}」在開啟後已在其他地方被更改。取代後，那些更改將會遺失。要取代嗎？"
        }
        Text::Close => "關閉",
        Text::CloseWindow => "關閉視窗",
        Text::Copy => "複製",
        Text::Crashed => "應用程式多次停止運作，已不再重新載入。",
        Text::Cut => "剪下",
        Text::Edit => "編輯",
        Text::Find => "尋找…",
        Text::FindNext => "尋找下一個",
        Text::FindPrevious => "尋找上一個",
        Text::Frozen => "應用程式沒有回應。重新載入後，未儲存的更改將會遺失。",
        Text::Fullscreen => "全螢幕",
        Text::Hide => "隱藏{app}",
        Text::Minimize => "最小化",
        Text::OpenAgain => "再次開啟",
        Text::Paste => "貼上",
        Text::Quit => "結束",
        Text::Recent => "最近使用的項目",
        Text::Redo => "重做",
        Text::Reload => "重新載入",
        Text::SelectAll => "全選",
        Text::TurnOn => {
            "1. 在列表中找到「{app}」。如果沒有，請按一下＋加入\n2. 開啟右側的開關\n3. 如果需要確認，請輸入 Mac 的密碼"
        }
        Text::Undo => "還原",
        Text::Unsaved => "未儲存的更改將會遺失。",
        Text::Wait => "等待",
        Text::Window => "視窗",
        Text::Working => "應用程式正在工作",
    }
}
