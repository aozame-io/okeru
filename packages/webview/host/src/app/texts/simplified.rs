//! In Chinese as it is written in China.
use super::Text;

pub(super) const fn text(text: Text) -> &'static str {
    match text {
        Text::AddApp => {
            "1. 点按＋，添加“{app}”\n2. 选择允许的 App 范围\n3. 阅读确认内容后继续，并输入 Mac 的密码"
        }
        Text::AlreadyOpen => "此应用的另一个版本正在运行。请先关闭，然后重新打开。",
        Text::Cancel => "取消",
        Text::Changed => "“{file}”在打开后已在别处被更改。覆盖后，那些更改将会丢失。要覆盖吗？",
        Text::Close => "关闭",
        Text::CloseWindow => "关闭窗口",
        Text::Copy => "复制",
        Text::Crashed => "应用多次停止运行，已不再重新加载。",
        Text::Cut => "剪切",
        Text::Edit => "编辑",
        Text::Find => "查找…",
        Text::FindNext => "查找下一个",
        Text::FindPrevious => "查找上一个",
        Text::Frozen => "应用没有响应。重新加载后，未保存的更改将会丢失。",
        Text::Fullscreen => "全屏",
        Text::Hide => "隐藏{app}",
        Text::Minimize => "最小化",
        Text::OpenAgain => "重新打开",
        Text::Paste => "粘贴",
        Text::Quit => "退出",
        Text::Recent => "最近使用的项目",
        Text::Redo => "重做",
        Text::Reload => "重新加载",
        Text::SelectAll => "全选",
        Text::TurnOn => {
            "1. 在列表中找到“{app}”。如果没有，请点按＋添加\n2. 打开右侧的开关\n3. 如果需要确认，请输入 Mac 的密码"
        }
        Text::Undo => "撤销",
        Text::Unsaved => "未保存的更改将会丢失。",
        Text::Wait => "等待",
        Text::Window => "窗口",
        Text::Working => "应用正在工作",
    }
}
