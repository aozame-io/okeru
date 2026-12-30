# フレームワーク

okeru はビルドで出力されたファイルを処理するため、特定のフレームワークに依存しません。フレームワークによって異なるのは、okeru を組み込む場所だけです。

| フレームワーク                               | okeru を組み込む場所                                   | テストしている構成                  |
| -------------------------------------------- | ------------------------------------------------------ | ----------------------------------- |
| [React](react.md)                            | Vite のプラグイン                                      | Vite                                |
| [React Router](react-router.md)              | Vite のプラグイン                                      | ブラウザのみ、静的出力、サーバー    |
| [TanStack Router](tanstack.md)               | Vite のプラグイン                                      | Vite                                |
| [TanStack Start](tanstack.md#tanstack-start) | Vite のプラグイン                                      | 静的出力、サーバー、Nitro           |
| [Preact](preact.md)                          | Vite のプラグイン                                      | Vite                                |
| [Vue](vue.md)                                | Vite のプラグイン                                      | Vite                                |
| [Svelte](svelte.md)                          | Vite のプラグイン                                      | Vite                                |
| [hono](hono.md)                              | ビルド後に実行するコマンド、サーバーではミドルウェアも | ブラウザで動く `hono/jsx`、サーバー |
| [Next.js](nextjs.md)                         | ビルド後に実行するコマンド                             | `output: 'export'`、サーバー        |
| [Astro](astro.md)                            | ビルド後に実行するコマンド                             | 静的出力、サーバー                  |
| [SvelteKit](sveltekit.md)                    | ビルド後に実行するコマンド、またはアダプターのラッパー | 静的出力、サーバー                  |
| [Nuxt](nuxt.md)                              | モジュール                                             | `nuxi generate`、サーバー           |

どの構成についても、変更のたびに実際のアプリをビルドし、オフラインで開けることを Chromium で確認しています。

## そのほかのフレームワーク

`index.html` のあるフォルダーを出力するビルドであれば、コマンドで処理できます。ビルドのあとに実行し、フォルダーが自動で見つからない場合は `okeru my-folder` のように指定してください。上の表にない環境での動作は確認していません。

表にないフレームワークを Vite で使っている場合は、[React](react.md) と同じようにプラグインを追加します。

## サーバーがページをレンダリングする場合

[オフラインのときに表示する](../offline.md) `offline.html` を用意し、[ページの `<head>`](../name-and-icon.md#サーバーがレンダリングするページのタグ) にマニフェストへのリンクを追加します。一度表示したページをオフラインでも開けるようにするには、[`visited`](../server-pages.md) にその URL を指定します。

## 対応していない構成と未確認の環境

- **サーバーを使う SvelteKit と Nuxt** では、ビルド後に `okeru` コマンドを実行する方法は使えません。サーバーのコードにファイルのサイズが埋め込まれているため、コマンドはエラーになります。[SvelteKit](sveltekit.md) と [Nuxt](nuxt.md) のページにある方法で組み込んでください
- **TanStack Start と React Router を Cloudflare や Netlify など、専用のプラグインを使う環境で動かす構成**は確認していません
- **Vercel** での動作は確認していません
