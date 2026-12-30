# Preact

## セットアップ

先に[パッケージをインストール](../install.md)してください。`public` に アイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置き、プラグインを追加します。`preact()` など、すでに `plugins` にあるものは残してください。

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
  const [{ online, ready, canInstall }, setState] = useState(pwa.get());
  useEffect(() => pwa.subscribe(setState), []);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {canInstall && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

- Safari やアプリ内ブラウザでは、`install()` がインストールの手順を表示します（[インストールボタン](../install-button.md)）
- `update()` はページを再読み込みします。ボタンが押されたときだけ呼び出してください（[更新](../updates.md)）

## 動作を確認する

`bun run build` と `bunx vite preview` を実行してページを開き、サーバーを止めてから再読み込みします。`bun run dev` はオフラインでは動きません。

サンプルアプリの[予定表](https://github.com/aozame-io/okeru/tree/main/examples/calendar)は Preact で作っています。
