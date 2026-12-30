# 設定とコマンド

アプリの設定は、`package.json` と同じ場所の `okeru.config.ts` に書けます。書いておけば、`bunx @okeru/mobile` をオプションなしで実行できます。コマンドで指定した値は、ファイルの値より優先されます。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/mobile/config';

export default defineConfig({
  mobile: {
    page: 'dist',
    id: 'io.example.app',
    allow: { camera: 'To show you to the others' },
  },
});
```

[`@okeru/pwa`](../../pwa/api/config.md) と [`@okeru/webview`](../../webview/api/config.md) の設定も、同じファイルに書けます。[TOML](../../pwa/api/config.md#toml-で書く) で書く場合は、`okeru.config.toml` の `[mobile]` に書きます。

## `mobile`

| オプション | コマンドライン  | 省略したとき                                                             | 内容                                                                                                                                                                                                                                       |
| ---------- | --------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `page`     | フォルダー名    | 自動で検出                                                               | ビルドした Web アプリのフォルダー                                                                                                                                                                                                          |
| `id`       | `--id`          |                                                                          | ほかのアプリと重複しない ID。ストアに公開したあとは変更できない。Android では `-` を `_` に置き換える                                                                                                                                      |
| `devices`  | `--for`         | すべて                                                                   | `['iphone', 'ipad', 'android']`                                                                                                                                                                                                            |
| `allow`    | `--allow`       | `{}`                                                                     | `camera`、`location`、`microphone` と、iPhone で表示する説明文（Android だけなら `true`）。説明文は[言語ごとに指定](../stores.md#多言語対応)できる。指定していない機能は使えない。コマンドラインでは `--allow "camera=…"` のように指定する |
| `icon`     | `--icon`        | マニフェストのアイコン。なければ `public` の `icon.svg`、`icon.png` など | SVG か、1024x1024 の正方形の画像のパス。このサイズは App Store で必要になる                                                                                                                                                                |
| `version`  | `--app-version` | `package.json` のバージョン                                              | ユーザーに表示するバージョン                                                                                                                                                                                                               |
| `build`    | `--build`       | バージョンから作成                                                       | ストアにアップロードするたびに大きくするビルド番号。`1.2.3` なら 1002003                                                                                                                                                                   |
| `team`     | `--team`        | Xcode で選択                                                             | Apple のチーム ID。`A1B2C3D4E5` など                                                                                                                                                                                                       |
| `outdir`   | `--out`         | `mobile`                                                                 | プロジェクトの出力先のフォルダー                                                                                                                                                                                                           |

`--for` と `--allow` は、繰り返して複数指定できます。

## `run`

```sh
bunx @okeru/mobile run iphone --on "iPhone 17"
```

出力済みのプロジェクトをビルドして、アプリを開きます。`iphone`、`ipad`、`android` のいずれかを指定します。`--on` には、シミュレーターの名前、[自分の iPhone や iPad](../developing.md#自分の-iphone-や-ipad-で開く) の設定に表示される名前、`adb devices` に表示される Android 端末の名前のいずれかを指定します。省略すると、使えるシミュレーターか Android 端末の中から自動で選びます。

## `dev`

```sh
bunx @okeru/mobile dev android
```

現在のフォルダーの Vite を起動し、そのページを、`run` と同じシミュレーターや端末のアプリに表示します。`--on` のほか、上の表の `--id`、`--allow`、`--icon`、`--team`、`--app-version` も指定できます。詳しくは[開発とデバッグ](../developing.md)を参照してください。

## コードから使う

`pack()` はプロジェクトを出力し、`open()` は `run` と同じ処理をします。どちらも Bun と Node で動きます。

```ts
import { open, pack } from '@okeru/mobile';

await pack({ page: 'dist', outdir: 'mobile', id: 'io.example.app' });
await open({ app: 'mobile', device: 'iphone' });
```

`pack()` には上の表のオプションを渡します。`page`、`outdir`、`id` は必須です。`okeru.config.ts` と、`package.json` のバージョンは読み込まないので、`version` も渡してください。

## ページで使う関数

`@okeru/mobile/page` には、アプリの中だけで使える機能があります。

- `appSystem()` は、アプリの中では `'ios'` か `'android'`、ブラウザでは `undefined` を返します。詳しくは[アプリで開いているかを調べる](../in-the-app.md#アプリで開いているかを調べる)を参照してください
- `signInAt(address, back)` は、サービスのページ `address` を端末のブラウザで開き、`back` で始まるリンクでアプリに戻ると、そのリンクを返します。ユーザーが途中で閉じた場合は `undefined` を返します。詳しくは[ログイン](../signing-in.md)を参照してください
