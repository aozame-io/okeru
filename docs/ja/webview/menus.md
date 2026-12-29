# メニュー

ウィンドウの上部（macOS では画面の上部）に表示されるメニューです。Web 標準には対応する API がないため、`@okeru/webview/page` の関数を使います。ブラウザでは何も起こらないので、同じビルドをウィンドウとブラウザの両方で使えます。

```ts
import { setMenu } from '@okeru/webview/page';

let isDark = false;

export async function showMenu(): Promise<void> {
  await setMenu([
    {
      label: 'File',
      items: [
        { label: 'Reload', key: 'CmdOrCtrl+R', onClick: () => location.reload() },
        { role: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'View',
      items: [
        {
          label: 'Dark',
          checked: isDark,
          onClick: () => {
            isDark = !isDark;
            void showMenu();
          },
        },
      ],
    },
  ]);
}
```

ページの起動時に呼び出してください。もう一度 `setMenu()` を呼び出すと、メニュー全体が新しい内容に置き換わります。項目のチェックマークを切り替えるときも、`setMenu()` を呼び出し直します。

## 項目のプロパティ

| プロパティ | 説明                                                                                  |
| ---------- | ------------------------------------------------------------------------------------- |
| `label`    | 項目に表示する文字列                                                                  |
| `key`      | ショートカットキー。例: `CmdOrCtrl+N`（macOS では Command、それ以外では Ctrl になる） |
| `onClick`  | 項目が選択されたときの処理                                                            |
| `checked`  | `true` ではチェックマークを表示し、`false` ではその分の余白だけを確保する             |
| `disabled` | 項目をグレーで表示し、選択できないようにする                                          |
| `items`    | サブメニューの項目                                                                    |
| `role`     | OS 標準の動作を割り当てる。`label` を省略すると英語で表示される                       |

`role` には、`undo`、`redo`、`cut`、`copy`、`paste`、`selectAll`、`minimize`、`fullscreen`、`close`、`quit`、`separator` のいずれかを指定します。`separator` は項目の間の区切り線です。

macOS では、「編集」メニューと、アプリを終了するためのメニューが、指定しなくても必ず表示されます。
