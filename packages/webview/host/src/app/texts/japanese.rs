//! In Japanese.
use super::Text;

pub(super) const fn text(text: Text) -> &'static str {
    match text {
        Text::AddApp => {
            "1. ＋をクリックして「{app}」を追加します\n2. 許可するアプリの範囲を選びます\n3. 確認画面の内容を読んで進み、Mac のパスワードを入力します"
        }
        Text::AlreadyOpen => {
            "このアプリの別のバージョンが開いています。閉じてから、もう一度開いてください。"
        }
        Text::Cancel => "キャンセル",
        Text::Changed => {
            "「{file}」は、開いたあとにほかの場所で変更されました。上書きすると、その変更は失われます。上書きしますか？"
        }
        Text::Close => "閉じる",
        Text::CloseWindow => "ウィンドウを閉じる",
        Text::Copy => "コピー",
        Text::Crashed => "アプリが何度も停止したため、再読み込みを中止しました。",
        Text::Cut => "カット",
        Text::Edit => "編集",
        Text::Find => "検索…",
        Text::FindNext => "次を検索",
        Text::FindPrevious => "前を検索",
        Text::Frozen => {
            "アプリが応答していません。再読み込みすると、保存していない変更は失われます。"
        }
        Text::Fullscreen => "フルスクリーン",
        Text::Hide => "{app}を非表示",
        Text::Minimize => "最小化",
        Text::OpenAgain => "もう一度開く",
        Text::Paste => "ペースト",
        Text::Quit => "終了",
        Text::Recent => "最近使った項目",
        Text::Redo => "やり直す",
        Text::Reload => "再読み込み",
        Text::SelectAll => "すべてを選択",
        Text::TurnOn => {
            "1. 一覧から「{app}」を探します。無ければ、＋をクリックして追加します\n2. 右側のスイッチをオンにします\n3. 確認を求められたら、Mac のパスワードを入力します"
        }
        Text::Undo => "元に戻す",
        Text::Unsaved => "保存していない変更は失われます。",
        Text::Wait => "待つ",
        Text::Window => "ウィンドウ",
        Text::Working => "アプリが作業中です",
    }
}
