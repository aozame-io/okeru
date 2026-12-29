# API

| ページ                     | 中身                                                 |
| -------------------------- | ---------------------------------------------------- |
| [ビルドの設定](options.md) | プラグイン・モジュール・コマンドに書けるすべての設定 |
| [コマンド](cli.md)         | `okeru`・`okeru clean`・`okeru doctor`               |
| [画面で使うもの](page.md)  | `startPwa()` と、ブラウザで使うほかの関数            |

## パッケージの入口

| 読み込む名前               | 中身                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `@okeru/pwa`               | [画面で使うもの](page.md)                                                               |
| `@okeru/pwa/vite`          | Vite のプラグイン `okeru()`                                                             |
| `@okeru/pwa/sveltekit`     | アダプターを包む `okeru()`（[SvelteKit](../frameworks/sveltekit.md)）                   |
| `@okeru/pwa/nuxt`          | [Nuxt](../frameworks/nuxt.md) のモジュール                                              |
| `@okeru/pwa/finish`        | 自分のスクリプトで使う `finish()`                                                       |
| `@okeru/pwa/cleanup-sw.js` | 使う人のブラウザから [okeru を外す](../troubleshooting.md#okeru-を外す)サービスワーカー |

どの入口にも型があります。

## `finish(folder, options)`

コマンドと同じことをします。[設定](options.md)も同じです。したことが返ります。

```js
// finish.mjs
import { finish } from '@okeru/pwa/finish';

const { files, bytes, offline, warnings } = await finish('dist', { needs: ['/*.wasm'] });
for (const warning of warnings) console.warn(warning);
console.log(`${files} files, ${bytes} bytes. Without a network: ${offline}`);
```

| 返るもの   | 中身                                                                      |
| ---------- | ------------------------------------------------------------------------- |
| `files`    | 残すファイルの数                                                          |
| `bytes`    | その大きさ                                                                |
| `id`       | この版の名前。中身が変わると、名前も変わる                                |
| `offline`  | 残していないアドレスで出すページ。無ければ `undefined`                    |
| `warnings` | ブラウザが黙って無視するもの。`finish()` は何も表示しないので、自分で出す |

インストールできなくなる間違いがあると、エラーを投げます。
