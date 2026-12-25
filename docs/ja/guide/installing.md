# インストール

## インストールのボタン

できることはブラウザによって違い、`way` で分かります。

| `way`       | 画面に出すもの                                                          |
| ----------- | ----------------------------------------------------------------------- |
| `'prompt'`  | `install()` を呼ぶボタン                                                |
| `'ios'`     | 共有メニューからホーム画面に追加する手順                                |
| `'mac'`     | ファイルメニューから Dock に追加する手順                                |
| `'browser'` | 本物のブラウザで開くための案内。LINE など、ほかのアプリの中で開いている |
| `undefined` | 何も出さない。もうインストールしてあるか、このブラウザではできない      |

```ts
import { startPwa } from '@okeru/okeru';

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
import { startPwa } from '@okeru/okeru';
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

## 名前と色

そのまま配られるフォルダ（`public`、SvelteKit では `static`）に `manifest.webmanifest` を置きます。書かなかったところは okeru が埋めます。

```json
{
  "name": "Tea Timer",
  "short_name": "Tea",
  "theme_color": "#00aa77",
  "background_color": "#ffffff"
}
```

Vite、Nuxt、サーバーを使う SvelteKit では、設定にも書けます: `okeru({ manifest: { name: 'Tea Timer' } })`

> [!IMPORTANT]
> ブラウザは、アプリを `id` で見分けます。`id` が無ければ `start_url` で見分けます。公開したあとは変えないでください。別のアプリだと受け取られます。`id` を書くなら、`/` や `/notes/` のように、アプリを置いたフォルダを書きます。サイトの先頭から数えるので、1 つのサイトの別々のフォルダに置いたアプリがどちらも `/` と書くと、ブラウザには同じアプリに見えます。

## アイコン

正方形の画像 1 枚（`package.json` の隣の `icon.png`、1024x1024）から、Android とパソコンのアイコン、端を切り抜かれても絵が欠けない maskable のアイコン、`apple-touch-icon.png`、`favicon.ico` を作ります。

- 別の画像を使うなら `okeru({ icon: 'art/logo.png' })` か `--icon art/logo.png`
- 透けている画像では、全面を塗る必要のある所に `background_color` を敷きます
- `icon.svg`・JPEG・WebP は、[sharp](https://sharp.pixelplumbing.com) が入っていれば使えます
- 自分で作ったアイコンやファイルはそのまま残り、足りないものだけが足されます
- 画像を変えると、アイコンのファイル名も変わります。Chrome がインストール済みの人に新しいアイコンを勧めるのは、名前が変わったときだからです

`splash: true`（`--splash`）で、iPhone と iPad がアプリを開く間に出す画面も作ります。`splash: { dark: '#000' }` でダークモード用も加わります。1 組につき、どのページも約 6 KB 増えます。iPhone の実機での見え方は確かめていません。

## ビルドが見つける間違い

アイコンが無い、大きさが manifest と違うなど、インストールできなくなる間違いがあるとビルドが止まります。スクリーンショット、ショートカット、`share_target`、`file_handlers`、`protocol_handlers` のように、ブラウザが黙って無視するものは警告します。

## サーバーが描くページ

フォルダの中のページと Nuxt のページには、必要なタグが自動で入ります。ほかのサーバーが描くページでは、head にこれを書いてください。ほかのアイコンは、決まった名前で見つけてもらえます。

```html
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
```

SvelteKit は、まだ無いファイルへのリンクがあると止まります。`static` に、名前だけでもよいので `manifest.webmanifest` を置いてください。
