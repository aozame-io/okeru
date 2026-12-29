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
