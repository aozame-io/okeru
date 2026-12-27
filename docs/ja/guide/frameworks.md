# フレームワーク別の入れ方

どのフレームワークでも、画像を置く、ビルドに足す、画面で 1 回呼ぶ、の 3 つです。プロジェクトがまだ無いなら、[最初のアプリ](first-app.md)から始めてください。パッケージの入れ方もそこにあります。vite-plugin-pwa か next-pwa を使っているなら、[ほかのライブラリから乗り換える](moving.md)も読んでください。

**画像:** `package.json` の隣に、1024x1024 の正方形の `icon.png` を置きます。

**画面での呼び出し:** ブラウザで動くコードの中で、1 回だけ呼びます。

```ts
import { startPwa } from '@okeru/pwa';

startPwa();
```

**ビルド:** 下から選んでください。仕上げるフォルダは okeru が見つけます。インストールできないアプリになるときは、理由を出して止まります。

## Vite（React・Preact・Vue・Svelte）

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

`react()` など、すでにあるプラグインはそのまま残します。

## Next.js・Astro・hono・サーバーを使わない SvelteKit

`package.json` で、ビルドのあとに `okeru` を、開発サーバーの前に `okeru clean` を動かします。

```json
{ "scripts": { "dev": "okeru clean && next dev", "build": "next build && okeru" } }
```

- `okeru clean` は、`localhost` でビルドを試したときに残ったサービスワーカーを片づけます。残っていると、古いアプリが出続けます。Vite のプラグインと Nuxt のモジュールは、自分で片づけます
- Next.js のサーバーでは、サービスワーカーが `public` に書き出されます。`.gitignore` に `public/sw.js` を足してください
- Next.js では、layout に置いた `'use client'` の部品の中で `startPwa()` を呼びます
- Astro は `offline.astro` を `offline/index.html` に書き出すので、自動では見つかりません。`astro.config.mjs` に `build: { format: 'file' }` と書くか、`okeru --offline offline/index.html` とします
- フォルダが見つからないときは、名前を渡します: `okeru my-folder`

## サーバーを使う SvelteKit

ビルドの途中でファイルの大きさが記録されるので、okeru はその中で、アダプターを包んで動かします。

```js
import { okeru } from '@okeru/pwa/sveltekit';
// vite.config.js
import node from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

export default { plugins: [sveltekit({ adapter: okeru(node()) })] };
```

## Nuxt

```ts
// nuxt.config.ts
export default defineNuxtConfig({ modules: ['@okeru/pwa/nuxt'] });
```

設定は名前の隣に書きます: `modules: [['@okeru/pwa/nuxt', { offline: 'page.html' }]]`

## サーバーがページを描くとき

[つながらないときに出る](offline.md) `offline.html` を作り、manifest を[ページの head](installing.md#サーバーが描くページ) に書きます。
