# インストールボタン

インストールの方法はブラウザによって異なります。現在のブラウザで何ができるかは、`startPwa()` から取得できる状態の `way` で分かります。

| `way`       | 表示する内容                                                                             |
| ----------- | ---------------------------------------------------------------------------------------- |
| `'prompt'`  | `install()` を呼び出すボタン                                                             |
| `'ios'`     | 共有メニューからホーム画面に追加する手順                                                 |
| `'mac'`     | 「ファイル」メニューから Dock に追加する手順                                             |
| `'browser'` | 通常のブラウザで開くための案内（LINE などのアプリ内ブラウザや WebView で開いている場合） |
| `undefined` | 何も表示しない（インストール済みか、このブラウザではインストールできない）               |

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();
const button = document.querySelector<HTMLButtonElement>('#install')!;
const hint = document.querySelector<HTMLElement>('#install-hint')!;
const hints = {
  ios: 'Open the share menu and choose “Add to Home Screen”.',
  mac: 'Choose “Add to Dock” in the File menu.',
  browser: 'Open this page in Safari or Chrome to install it.',
};

pwa.subscribe(({ way }) => {
  button.hidden = way !== 'prompt';
  hint.textContent = way === undefined || way === 'prompt' ? '' : hints[way];
});
button.addEventListener('click', () => {
  void pwa.install();
});
```

React では次のように書きます。

```tsx
import { startPwa } from '@okeru/pwa';
import { useSyncExternalStore } from 'react';

const pwa = startPwa();

export function InstallButton() {
  const way = useSyncExternalStore(
    pwa.subscribe,
    () => pwa.get().way,
    () => undefined,
  );
  if (way === 'ios') return <p>Open the share menu and choose “Add to Home Screen”.</p>;
  return way === 'prompt' ? <button onClick={() => void pwa.install()}>Install</button> : null;
}
```

ボタンを 1 回押すごとに、確認のダイアログを 1 回だけ表示できます。ユーザーが拒否すると、ブラウザが再びインストールを受け付けるまで `way` は `undefined` になります。ボタンは画面を覆う形にせず、操作の邪魔にならない場所に置いてください。

LINE や Instagram などのアプリ内ブラウザは、ユーザーエージェントで判別しています。実際のアプリ内での動作は、まだ確認していません。

サンプルアプリの[タイマー](https://github.com/aozame-io/okeru/blob/main/examples/timer/src/App.vue)に、Vue での実装例があります。
