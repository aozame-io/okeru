# API

| ページ                           | 内容                                                           |
| -------------------------------- | -------------------------------------------------------------- |
| [ビルドのオプション](options.md) | プラグイン、モジュール、コマンドに指定できるすべてのオプション |
| [okeru.config.ts](config.md)     | オプションを書く設定ファイル                                   |
| [コマンドライン](cli.md)         | `okeru`、`okeru clean`、`okeru doctor`                         |
| [ページで使う関数](page.md)      | `startPwa()` など、ブラウザで使う関数                          |

## パッケージのエントリーポイント

| import するパス            | 内容                                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| `@okeru/pwa`               | [ページで使う関数](page.md)                                                                           |
| `@okeru/pwa/vite`          | Vite のプラグイン `okeru()`                                                                           |
| `@okeru/pwa/hono`          | `okeru()`。サーバー用のミドルウェア（[hono](../frameworks/hono.md#サーバーでレンダリングする場合)）   |
| `@okeru/pwa/push`          | `createPush()`。サーバーから[通知](../notifications.md#3-サーバーを用意する)を送る                    |
| `@okeru/pwa/sveltekit`     | アダプターをラップする `okeru()`（[SvelteKit](../frameworks/sveltekit.md)）                           |
| `@okeru/pwa/nuxt`          | [Nuxt](../frameworks/nuxt.md) のモジュール                                                            |
| `@okeru/pwa/config`        | [okeru.config.ts](config.md) で使う `defineConfig()`                                                  |
| `@okeru/pwa/finish`        | 自分のスクリプトから呼び出す `finish()`                                                               |
| `@okeru/pwa/cleanup-sw.js` | ユーザーのブラウザから [okeru を削除する](../troubleshooting.md#okeru-の使用をやめる)サービスワーカー |

すべてのエントリーポイントに型定義があります。

## `finish(folder, options)`

コマンドと同じ処理を行う関数です。指定できる[オプション](options.md)も同じで、処理の結果を返します。

```js
// finish.mjs
import { finish } from '@okeru/pwa/finish';

const { files, bytes, offline, warnings } = await finish('dist', { needs: ['/*.wasm'] });
for (const warning of warnings) console.warn(warning);
console.log(`${files} files, ${bytes} bytes. Without a network: ${offline}`);
```

| 戻り値のプロパティ | 内容                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------------- |
| `files`            | キャッシュするファイルの数                                                                    |
| `bytes`            | キャッシュするファイルの合計サイズ                                                            |
| `id`               | このバージョンの識別子。内容が変わると、別の値になる                                          |
| `offline`          | キャッシュされていない URL で表示するページ。ない場合は `undefined`                           |
| `warnings`         | ブラウザがエラーを出さずに無視する設定。`finish()` は何も出力しないため、呼び出し側で表示する |

アプリをインストールできなくなる問題がある場合は、例外を投げます。
