# インストールボタン

`canInstall` が `true` の間だけボタンを表示し、押されたら `install()` を呼び出します。どのブラウザでも、必要なコードはこれだけです。

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();
const button = document.querySelector<HTMLButtonElement>('#install')!;

pwa.subscribe(({ canInstall }) => {
  button.hidden = !canInstall;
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
  const canInstall = useSyncExternalStore(
    pwa.subscribe,
    () => pwa.get().canInstall,
    () => false,
  );
  return canInstall && <button onClick={() => void pwa.install()}>Install</button>;
}
```

`install()` の動作はブラウザによって変わりますが、アプリ側で判別する必要はありません。

| ページを開いている場所                                   | `install()` の動作                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------ |
| Chrome や Edge など、Chromium 系のブラウザ               | ブラウザがインストールの確認を表示する                             |
| iPhone と iPad の Safari など                            | ホーム画面に追加する手順を表示する（ページからは追加できないため） |
| Mac の Safari                                            | Dock に追加する手順を表示する                                      |
| LINE などのアプリ内ブラウザや WebView                    | 通常のブラウザで開き直す手順を表示する                             |
| インストール済み、またはインストールに対応していない環境 | 何もしない（`canInstall` は `false`）                              |

手順は、`<html>` の `lang` が `ja` なら日本語、それ以外の言語なら英語で表示します。`lang` を指定していないページでは、ブラウザの言語に合わせます。[ほかの言語を追加したり、文章を変えたりすることもできます](languages.md#インストール手順)。

`install()` は、アプリがインストールされると `true` を返します。手順を表示した場合は、実際に追加されたかどうかを Safari から取得できないため、`false` を返します。

ユーザーがインストールを断ったのか、手順を表示したのかを区別するには、呼び出す前の `way` を確認します。

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();

export async function install(): Promise<'installed' | 'refused' | 'steps'> {
  const { way } = pwa.get();
  if (await pwa.install()) return 'installed';
  return way === 'prompt' ? 'refused' : 'steps';
}
```

## 独自の手順を表示する

独自のデザインで手順を表示する場合は、`way` の値で表示を切り替えます。`install()` は、`way` が `'prompt'` のときだけ呼び出してください。

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();
const hint = document.querySelector<HTMLElement>('#install-hint')!;
const hints = {
  ios: 'Open the share menu and choose “Add to Home Screen”.',
  mac: 'Choose “Add to Dock” in the File menu.',
  browser: 'Open this page in Safari or Chrome to install it.',
};

pwa.subscribe(({ way }) => {
  hint.textContent = way === undefined || way === 'prompt' ? '' : hints[way];
});
```

| `way`       | ページを開いている場所                                   |
| ----------- | -------------------------------------------------------- |
| `'prompt'`  | ブラウザが確認を表示できる。`install()` を呼び出す       |
| `'ios'`     | iPhone または iPad                                       |
| `'mac'`     | Mac の Safari                                            |
| `'browser'` | アプリ内ブラウザまたは WebView                           |
| `undefined` | インストール済み、またはインストールに対応していない環境 |

## 注意点

確認のダイアログは、ボタンを 1 回押すごとに 1 回だけ表示できます。ユーザーが拒否すると、ブラウザが再びインストールを受け付けるまで `canInstall` は `false` になります。ボタンは画面を覆う形にせず、操作の邪魔にならない場所に置いてください。

LINE や Instagram などのアプリ内ブラウザは、ユーザーエージェントで判別しています。この判別と手順の内容は、実際のアプリや iPhone の実機ではまだ確認していません。

サンプルアプリの[タイマー](https://github.com/aozame-io/okeru/blob/main/examples/timer/src/App.vue)では、独自の手順を Vue で表示しています。
