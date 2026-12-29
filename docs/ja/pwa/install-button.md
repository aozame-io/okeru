# インストールのボタン

できることはブラウザによって違い、`way` で分かります。

| `way`       | 画面に出すもの                                                          |
| ----------- | ----------------------------------------------------------------------- |
| `'prompt'`  | `install()` を呼ぶボタン                                                |
| `'ios'`     | 共有メニューからホーム画面に追加する手順                                |
| `'mac'`     | ファイルメニューから Dock に追加する手順                                |
| `'browser'` | 本物のブラウザで開くための案内。LINE など、ほかのアプリの中で開いている |
| `undefined` | 何も出さない。もうインストールしてあるか、このブラウザではできない      |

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

React ではこう書きます。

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

確認の画面が出るのは、1 回の機会につき 1 度です。断られると、ブラウザが次の機会をくれるまで `way` は `undefined` になります。画面をふさぐ形ではなく、邪魔にならない場所に置いてください。

LINE や Instagram などは、ブラウザが名乗る名前で見分けています。本物のアプリの中では、まだ確かめていません。

サンプルの[タイマー](https://github.com/aozame-io/okeru/blob/main/examples/timer/src/App.vue)は、これを Vue で書いています。
