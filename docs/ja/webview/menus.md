# メニュー

窓の上に出るメニューです。Mac では画面の上に出ます。Web に名前が無いので、`@okeru/webview/page` にあります。ブラウザでは何もしないので、ビルドは 1 つで両方に使えます。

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

画面が始まったときに呼びます。`setMenu()` をもう一度呼ぶと、前のものと入れ替わります。印を付けたり外したりするときも、こうして呼び直します。

## 項目に書けるもの

| 書くもの   | 意味                                                       |
| ---------- | ---------------------------------------------------------- |
| `label`    | 項目の言葉                                                 |
| `key`      | `CmdOrCtrl+N` など。Mac では Command、ほかでは Ctrl になる |
| `onClick`  | 選ばれたときにすること                                     |
| `checked`  | `true` なら印が付き、`false` なら印の場所だけが空く        |
| `disabled` | 灰色になり、選べなくなる                                   |
| `items`    | 中のメニューの項目                                         |
| `role`     | OS がすること。`label` を書かなければ、言葉は英語になる    |

`role` は、`undo`・`redo`・`cut`・`copy`・`paste`・`selectAll`・`minimize`・`fullscreen`・`close`・`quit`・`separator` のどれかです。`separator` は項目の間の線です。

Mac では、終了と編集のメニューは、書かなくても付きます。
