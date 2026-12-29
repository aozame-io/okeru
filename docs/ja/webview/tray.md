# トレイ

時計の近くに出る小さな絵です。タイマーやメッセージのアプリのように、窓を閉じても動き続けるアプリで使います。

```ts
import { setTray, showWindow } from '@okeru/webview/page';

await setTray({
  tooltip: 'Notes',
  staysOpen: true,
  items: [{ label: 'Open', onClick: showWindow }, { role: 'quit' }],
});
```

トレイを使うことを、アプリを作るときに言っておきます。

```sh
npx @okeru/webview dist --id io.example.app --allow tray
```

| 書くもの     | 意味                                                                          |
| ------------ | ----------------------------------------------------------------------------- |
| `items`      | 開くメニューの項目。書き方は[メニュー](menus.md)と同じ                        |
| `staysOpen`  | 最後の窓を閉じても、アプリが動き続ける                                        |
| `tooltip`    | 絵にマウスを乗せたときに出る言葉                                              |
| `icon`       | アプリの中の PNG の場所。`/tray.png` など。書かなければアプリのアイコンになる |
| `isTemplate` | Mac で、絵を黒い形として扱い、ほかの絵と同じ色で出す                          |
| `onClick`    | 押されたときにすること。Linux では押すとメニューが開くので、呼ばれない        |

`setTray(null)` で消えます。`hideWindow()` は窓を隠し、`showWindow()` は窓を前に出します。

- **戻り道を作る。** 絵を押すと、Windows では窓が戻ります。Mac と Linux ではメニューが開くので、窓を出す項目を必ず入れてください
- **Linux** のトレイには、`libayatana-appindicator3-1`（`.deb` で入れると一緒に入ります）と、トレイを出すデスクトップが要ります。GNOME では拡張機能が要ります。無いと `setTray()` は失敗します
- **Windows** では、窓を隠したままアプリをもう一度開くと、2 つ目のアプリが始まります。Mac と Linux では窓が戻ります
