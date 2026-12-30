# React

Vite を使う React アプリ向けの説明です。[React Router](react-router.md)、[TanStack Router と TanStack Start](tanstack.md)、[Next.js](nextjs.md) には専用のページがあります。

## セットアップ

先に[パッケージをインストール](../install.md)してください。`public` に、アイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置き、プラグインを追加します。`react()` など、すでに `plugins` にあるものは残してください。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## アプリの状態を表示する

オフラインであることの表示、新しいバージョンの通知、インストールボタンは、1 つのコンポーネントにまとめられます。`<PwaNotice />` をアプリの任意の場所に置いてください。

```tsx
// src/PwaNotice.tsx
import { startPwa } from '@okeru/pwa';
import { useSyncExternalStore } from 'react';

const pwa = startPwa();

export function PwaNotice() {
  const { online, ready, canInstall } = useSyncExternalStore(pwa.subscribe, pwa.get);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {canInstall && <button onClick={() => void pwa.install()}>Install</button>}
    </aside>
  );
}
```

`startPwa()` は複数のファイルから呼び出せます。起動するのは一度だけで、何度呼び出しても同じオブジェクトを返します。

- Safari やアプリ内ブラウザでは、`install()` がインストールの手順を表示します（[インストールボタン](../install-button.md)）
- `update()` はページを再読み込みします。ボタンが押されたときだけ呼び出してください（[更新](../updates.md)）

## 動作を確認する

`bun run build` と `bunx vite preview` を実行してページを開き、サーバーを止めてから再読み込みします。`bun run dev` はオフラインでは動きません。

サンプルアプリの[アルバム](https://github.com/aozame-io/okeru/tree/main/examples/album)と[やること](https://github.com/aozame-io/okeru/tree/main/examples/todo)は React で作っています。
