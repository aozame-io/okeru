# トレイ

時計の近くに表示される小さなアイコンです。`setWhenClosed('tray')` を指定すると、[ウィンドウを閉じたあと](closing.md)も、トレイで動作を続けます。

```ts
import { setTray, setWhenClosed, showWindow } from '@okeru/webview/page';

await setTray({
  tooltip: 'Notes',
  items: [{ label: 'Open', onClick: showWindow }, { role: 'quit' }],
});
await setWhenClosed('tray');
```

トレイを使うには、アプリの作成時に権限を指定します。

```sh
bunx @okeru/webview dist --id io.example.app --allow tray
```

| プロパティ   | 説明                                                                                                           |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| `items`      | メニューの項目。書き方は[メニュー](menus.md)と同じ                                                             |
| `staysOpen`  | `setWhenClosed('tray')` の以前の書き方。macOS では Dock にも残る                                               |
| `tooltip`    | アイコンにマウスポインターを重ねたときに表示する文字列                                                         |
| `icon`       | アプリに含まれる PNG 画像のパス。例: `/tray.png`。省略するとアプリのアイコンになる                             |
| `isTemplate` | macOS で、画像を黒一色の図形として扱い、ほかのアイコンと同じ色で表示する                                       |
| `onClick`    | クリックされたときの処理。macOS ではメニューも開く。Linux ではクリックするとメニューが開くため、呼び出されない |

`setTray(null)` を呼び出すと、トレイのアイコンを削除します。`hideWindow()` はウィンドウを隠し、`showWindow()` は再び表示します。

- **ウィンドウを再表示する手段を用意する。** アイコンをクリックすると、Windows ではウィンドウが再表示されますが、macOS と Linux ではメニューが開きます。メニューには、ウィンドウを表示する項目を必ず入れてください
- **Linux** では、`libayatana-appindicator3-1`（`.deb` の推奨パッケージに含まれます）と、トレイに対応したデスクトップ環境が必要です。GNOME では拡張機能が必要です。これらがない場合、`setTray()` は失敗します
- ウィンドウを隠した状態で**アプリをもう一度開く**と、どの OS でも、隠していたウィンドウが再表示されます
