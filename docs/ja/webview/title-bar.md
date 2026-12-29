# タイトルバーを自分で描画する

OS のタイトルバーをなくし、その場所にページの内容を表示できます。タブ、検索欄、メニューなどを、ウィンドウの一番上に置けます。Web 標準の [Window Controls Overlay](https://developer.mozilla.org/ja/docs/Web/API/Window_Controls_Overlay_API) と同じ設定を使うので、Chrome や Edge でインストールした PWA でも、同じページが動作します。

使うには、マニフェストに `display_override` を追加します。

```json
{
  "name": "Notes",
  "display": "standalone",
  "display_override": ["window-controls-overlay"]
}
```

## タイトルバーを作る

タイトルバーは普通の要素として作り、CSS で位置と、つかんで動かせる場所を指定します。

```css
.title-bar {
  position: fixed;
  top: 0;
  left: env(titlebar-area-x, var(--titlebar-area-x, 0px));
  width: env(titlebar-area-width, var(--titlebar-area-width, 100%));
  height: env(titlebar-area-height, var(--titlebar-area-height, 32px));
  app-region: drag;
  --app-region: drag;
}
.title-bar :is(button, input) {
  app-region: no-drag;
  --app-region: no-drag;
}
```

`env()` と `app-region` が Web 標準の書き方です。macOS と Linux の WebView はどちらにも対応していないため、okeru は同じ名前の CSS 変数を用意します。上のように両方を書いておくと、すべての OS と、インストールした PWA で動作します。

- `drag` を指定した部分をつかむとウィンドウが動き、ダブルクリックすると最大化します。macOS では、ダブルクリックしたときの動作はシステム設定に従います
- ボタンや入力欄には `no-drag` を指定してください。指定しないと、クリックできないことがあります
- `titlebar-area-*` は、最小化や閉じるなどのボタンを除いた範囲です。ボタンの下にもタイトルバーの色を付けるには、外側に幅 100% の要素を置きます

## ボタンと高さ

| OS      | ボタン                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------- |
| macOS   | OS の信号機ボタンを左上に表示する。タイトルバーの高さの中央に自動で配置する                       |
| Windows | okeru が右上に表示する。Windows 11 では、最大化ボタンにマウスを重ねるとスナップの候補が表示される |
| Linux   | okeru が右上に表示する。デスクトップ環境でのボタンの配置の設定は反映しない                        |

高さは最初は 32 ピクセルです。変更するには `setTitleBarHeight()` を呼び出します。ボタンの位置と `titlebar-area-*` の値も一緒に変わります。

```ts
import { setTitleBarHeight } from '@okeru/webview/page';

await setTitleBarHeight(40);
```

`0` を渡すとボタンも表示されなくなります。[透明なウィンドウ](window-and-icon.md#透明なウィンドウ)と組み合わせると、枠のない小さなウィジェットを作れます。その場合は、ウィンドウを閉じる方法をページに用意してください。

Windows と Linux のボタンの色は、ページの `body` の文字色と同じです。変更するには、ページの CSS で指定します。

```css
okeru-window-buttons {
  color: white;
}
```

自分でボタンを作る場合は、[`setWindowState()`](window-and-icon.md#大きさと位置) と `window.close()` を使います。

## 状態を調べる

`navigator.windowControlsOverlay` を、すべての OS で使えます。TypeScript の型は、`@okeru/webview/page` をインポートすると追加されます。

```ts
const { windowControlsOverlay } = navigator;

windowControlsOverlay.visible;
windowControlsOverlay.getTitlebarAreaRect(); // x, y, width, height
windowControlsOverlay.addEventListener('geometrychange', () => {
  console.log(windowControlsOverlay.getTitlebarAreaRect());
});
```

全画面表示の間は `visible` が `false` になり、ボタンは表示されません。`--titlebar-area-height` の値はそのままなので、タイトルバーは表示し続けられます。

## 注意

- 設定はアプリのすべてのウィンドウに適用されます
- Windows と Linux では、[メニュー](menus.md)はウィンドウに表示されません。ショートカットキーは動作します。メニューはページの中に作ってください
- `@media (display-mode: window-controls-overlay)` は、okeru のウィンドウでは一致しません
- macOS では、ほかのウィンドウの後ろにあるウィンドウは、一度クリックして手前に出してから動かせます
- ウィンドウの端をつかんで大きさを変える操作は、すべての OS で使えます。Linux では、ページの端の 5 ピクセルがその場所になります
