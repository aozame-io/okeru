# React

Vite を使う React アプリ向けの説明です。Next.js については[専用のページ](nextjs.md)を参照してください。

## セットアップ

先に[パッケージをインストール](../install.md)してください。`package.json` と同じ場所に 1024x1024 の正方形の `icon.png` を置き、プラグインを追加します。`react()` など、すでに `plugins` にあるものは残してください。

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
  const { online, ready, way } = useSyncExternalStore(pwa.subscribe, pwa.get);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {way === 'prompt' && <button onClick={() => void pwa.install()}>Install</button>}
    </aside>
  );
}
```

`startPwa()` は複数のファイルから呼び出せます。起動するのは一度だけで、何度呼び出しても同じオブジェクトを返します。

- Safari やアプリ内ブラウザでは `way` の値が変わるため、ボタンは表示されません。代わりに手順を表示してください（[インストールボタン](../install-button.md)）
- `update()` はページを再読み込みします。ボタンが押されたときだけ呼び出してください（[更新](../updates.md)）

## 動作を確認する

`npm run build` と `npx vite preview` を実行してページを開き、サーバーを止めてから再読み込みします。`npm run dev` はオフラインでは動きません。

サンプルアプリの[アルバム](https://github.com/aozame-io/okeru/tree/main/examples/album)と[やること](https://github.com/aozame-io/okeru/tree/main/examples/todo)は React で作っています。
