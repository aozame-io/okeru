# Preact

## セットアップ

先に[パッケージをインストール](../install.md)してください。`package.json` と同じ場所に 1024x1024 の正方形の `icon.png` を置き、プラグインを追加します。`preact()` など、すでに `plugins` にあるものは残してください。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## アプリの状態を表示する

オフラインであることの表示、新しいバージョンの通知、インストールボタンは、1 つのコンポーネントにまとめられます。アプリの任意の場所に置いて使います。`preact/compat` は不要です。

```jsx
// src/PwaNotice.jsx
import { startPwa } from '@okeru/pwa';
import { useEffect, useState } from 'preact/hooks';

const pwa = startPwa();

export function PwaNotice() {
  const [{ online, ready, way }, setState] = useState(pwa.get());
  useEffect(() => pwa.subscribe(setState), []);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {way === 'prompt' && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

- Safari やアプリ内ブラウザでは `way` の値が変わるため、ボタンは表示されません。代わりに手順を表示してください（[インストールボタン](../install-button.md)）
- `update()` はページを再読み込みします。ボタンが押されたときだけ呼び出してください（[更新](../updates.md)）

## 動作を確認する

`npm run build` と `npx vite preview` を実行してページを開き、サーバーを止めてから再読み込みします。`npm run dev` はオフラインでは動きません。

サンプルアプリの[予定表](https://github.com/aozame-io/okeru/tree/main/examples/calendar)は Preact で作っています。
