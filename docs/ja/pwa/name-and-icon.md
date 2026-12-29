# 名前・色・アイコン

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
