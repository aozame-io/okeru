# ウィンドウとアイコンの表示

ページの外側で、OS がアプリをどのように表示するかを変更します。

## 大きさと位置

```ts
import { getWindowBounds, setWindowState } from '@okeru/webview/page';

const { state, x, y, width, height } = await getWindowBounds();
await setWindowState(state === 'maximized' ? 'normal' : 'maximized');
```

| 目的                             | 使う API                                                           |
| -------------------------------- | ------------------------------------------------------------------ |
| ページの大きさを調べる           | `innerWidth` と `innerHeight`。変化は `resize` イベントで受け取る  |
| ウィンドウの大きさと位置を調べる | `getWindowBounds()`                                                |
| 最大化する、元に戻す             | `setWindowState('maximized')`、`setWindowState('normal')`          |
| 全画面で表示する                 | `setWindowState('fullscreen')`、または要素の `requestFullscreen()` |
| 最小化する                       | `setWindowState('minimized')`                                      |
| 大きさを変える                   | `resizeTo(width, height)`、`resizeBy(x, y)`                        |
| 移動する                         | `moveTo(x, y)`、`moveBy(x, y)`                                     |

- `state` は `normal`、`maximized`、`minimized`、`fullscreen` のいずれかです
- 数値の単位は CSS ピクセルで、位置は画面全体の座標、大きさはウィンドウの枠を含みます。`getWindowBounds()` で得た値は、そのまま `resizeTo()` と `moveTo()` に渡せます
- ウィンドウを動かすのは OS なので、変更が反映されるまでに少し時間がかかります。直後に値を調べず、`resize` イベントを待ってください
- 最大化や全画面表示の間に `resizeTo()` か `moveTo()` を呼び出すと、元の大きさに戻してから変更します。幅と高さは 120 ピクセルより小さくなりません。また、ユーザーが操作できなくなる位置には移動しません
- 操作できるのは、呼び出したページのウィンドウだけです。ほかのウィンドウは変わりません
- Linux では、`x`、`y`、`moveTo()` は X11 でのみ使えます。Wayland では、アプリがウィンドウの位置を知る方法がありません
- ブラウザでは、`getWindowBounds()` はブラウザから得られる値を返し、`setWindowState()` は何もしません

これらの API に `--allow` の指定は必要ありません。

## 複数のウィンドウ

`window.open()` で、アプリのページを別のウィンドウで開けます。大きさと位置は、通常の Web ページと同じ書き方で指定します。

```ts
window.open('/settings.html', '', 'width=480,height=600,left=100,top=80');
```

- 大きさはウィンドウの中のページの大きさ、位置は画面全体の座標です。単位はどちらも CSS ピクセルです
- 指定しない場合は、同じページのウィンドウを前回閉じたときの大きさと位置で開きます。大きさと位置は、`/settings.html` のようなページごとに記憶します。`?` と `#` 以降は区別しません
- 同じページのウィンドウがすでに開いている場合は、同じ大きさで、少しずらして開きます。アプリ全体を終了したときは、最初に開いたウィンドウの大きさと位置を次回に使います
- `window.open()` は `null` を返します。開いたウィンドウの `opener` も `null` です

編集中のタブなどを新しいウィンドウに渡す方法は、[タブを別のウィンドウに切り離す](./tabs.md)を参照してください。

ウィンドウ同士の連絡には [`BroadcastChannel`](https://developer.mozilla.org/ja/docs/Web/API/BroadcastChannel) を使います。メッセージは、送信したウィンドウを除く、アプリのほかのウィンドウに届きます。

```ts
const channel = new BroadcastChannel('notes');

export const tellOthers = (id: string): void => channel.postMessage({ changed: id });
channel.addEventListener('message', ({ data }) => {
  console.log('changed in another window:', data.changed);
});
```

Windows では、アプリをもう一度起動すると、別のプロセスとして動作します。その場合、互いのウィンドウにメッセージは届きません。`window.open()` で開いたウィンドウには届きます。

## 常に手前に表示する

`setAlwaysOnTop(true)` を呼び出すと、ユーザーがほかのアプリを操作している間も、ウィンドウが手前に表示されます。タイマー、小さなプレーヤー、メモなどに向いています。元に戻すには `setAlwaysOnTop(false)` を呼び出します。

```ts
import { setAlwaysOnTop } from '@okeru/webview/page';

document.querySelector('#pin')?.addEventListener('change', (event) => {
  void setAlwaysOnTop((event.target as HTMLInputElement).checked);
});
```

使うには、アプリの作成時に権限を指定します。

```sh
bunx @okeru/webview dist --id io.example.app --allow top
```

- 設定はウィンドウごとに分かれていて、開いた直後は無効です。ユーザーの選択を次回も使うには、`localStorage` などに保存し、ページの読み込み時に `setAlwaysOnTop()` を呼び出してください
- Linux では、X11 でのみ使えます。Wayland ではアプリから指定できないため、呼び出しても何も起こりません
- ブラウザでは何もしません

## アイコンの数字と進み具合

Dock やタスクバーにあるアプリのアイコンに、未読の件数などの数字（バッジ）と、処理の進み具合を表示できます。バッジには、Web 標準の [Badging API](https://developer.mozilla.org/ja/docs/Web/API/Badging_API) と同じ名前を使います。

```ts
import { setProgress } from '@okeru/webview/page';

await navigator.setAppBadge(5); // a number
await navigator.setAppBadge(); // a mark without one
await navigator.clearAppBadge();

await setProgress(0.4); // from 0 to 1
await setProgress(null); // takes it away
```

使うには、アプリの作成時に `--allow badge` を指定します。指定していない場合、`navigator.setAppBadge()` は用意されません。

|                | macOS         | Windows        | Linux                                                 |
| -------------- | ------------- | -------------- | ----------------------------------------------------- |
| 表示する場所   | Dock          | タスクバー     | Ubuntu の Dock、Dash to Dock、KDE Plasma のタスクバー |
| 100 以上の数字 | そのまま      | `99+`          | そのまま                                              |
| 数字のない印   | `•`           | 赤い丸         | `1`                                                   |
| 進み具合       | アプリで 1 つ | ウィンドウごと | アプリで 1 つ                                         |

- バッジはアプリ全体で 1 つです。どのウィンドウから呼び出しても、最後に設定した値になります。複数のウィンドウを開くアプリでは、件数の合計を 1 か所で計算して設定してください
- 進み具合はウィンドウごとに設定します。macOS と Linux では、最後に呼び出したウィンドウの値を表示し、そのウィンドウが閉じるか `null` を設定すると、ほかのウィンドウの値に戻ります
- Linux では、[インストーラー](installer.md)で入れたアプリにだけ表示されます。デスクトップ環境が、インストールされた `.desktop` ファイルからアイコンを探すためです。GNOME の標準の画面のように、対応していない環境では何も起こりません
- バッジはアプリを終了すると消えます。ブラウザでは、`setProgress()` は何もしません

## 透明なウィンドウ

`--allow transparent` を指定して作成したアプリでは、ページが何も描画していない部分から、ウィンドウの後ろが見えます。画面に浮かぶ時計やマスコットなどに向いています。

```sh
bunx @okeru/webview dist --id io.example.app --allow transparent
```

```css
html {
  background: rgb(20 20 30 / 60%);
}
```

- どの部分をどの程度透かすかは、CSS で決めます。何も指定しなければ背景は完全に透明なので、ページの `html` か `body` に背景色を付けている場合は、その色が表示されます
- 指定はアプリのすべてのウィンドウに適用されます。透明にしないウィンドウでは、`html` に不透明な背景色を付けてください
- 透明な部分をクリックしても、後ろのアプリには届きません。後ろをぼかす効果はありません
- ページの読み込み中も背景が透明になるため、マニフェストの `background_color` は使われません
- Linux では、デスクトップ環境のコンポジターが必要です。GNOME や KDE Plasma には標準で含まれています。ない環境では、透明な部分が黒くなります
- macOS では、WebView の公開されていない機能を使います。App Store で配布するアプリでは使わないでください
- ブラウザで開いたときは、透明になりません
