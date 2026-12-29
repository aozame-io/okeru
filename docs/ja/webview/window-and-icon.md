# ウィンドウとアイコンの表示

ページの外側で、OS がアプリをどのように表示するかを変更します。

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
