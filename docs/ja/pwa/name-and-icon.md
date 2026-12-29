# アプリ名・色・アイコン

## アプリ名と色

静的ファイルのフォルダー（`public`、SvelteKit では `static`）に `manifest.webmanifest` を置きます。省略した項目は okeru が補います。

```json
{
  "name": "Tea Timer",
  "short_name": "Tea",
  "theme_color": "#00aa77",
  "background_color": "#ffffff"
}
```

Vite、Nuxt、サーバーを使う SvelteKit では、オプションでも同じ内容を指定できます。`okeru({ manifest: { name: 'Tea Timer' } })` のように書きます。

> [!IMPORTANT]
> ブラウザはアプリを `id` で識別し、`id` がない場合は `start_url` で識別します。公開後は変更しないでください。変更すると、別のアプリとして扱われます。`id` を指定する場合は、`/` や `/notes/` のように、アプリを配信するフォルダーのパスを書きます。このパスはサイトのルートを基準に解釈されます。同じサイトの別々のフォルダーにある 2 つのアプリがどちらも `/` を指定すると、ブラウザは同じアプリとみなします。

## アイコン

1 枚の正方形の画像（`package.json` と同じ場所に置いた 1024x1024 の `icon.png`）から、Android とデスクトップ用のアイコン、maskable アイコン、`apple-touch-icon.png`、`favicon.ico` を生成します。maskable アイコンの絵柄は、切り抜かれない範囲に収めます。

- 別の画像を使うには、`okeru({ icon: 'art/logo.png' })` または `--icon art/logo.png` と指定します
- 画像に透明な部分がある場合、スマートフォン用のアイコンだけは背景を `background_color` で塗りつぶします。スマートフォンでは、透明な部分のない正方形が必要なためです
- [sharp](https://sharp.pixelplumbing.com) をインストールすると、`icon.svg`、JPEG、WebP も使えます
- 自分で用意したアイコンやファイルは変更せず、足りないものだけを追加します
- 画像を変えると、アイコンのファイル名も変わります。これにより Chrome がアイコンの変更を検知し、インストール済みのユーザーに新しいアイコンへの更新を提案します

`splash: true`（`--splash`）を指定すると、iPhone と iPad でアプリの起動中に表示されるスプラッシュ画面を生成します。`splash: { dark: '#000' }` を指定すると、ダークモード用の画面も生成します。各ページには、ライト用、ダーク用それぞれにつき約 6 KB 分のリンクが追加されます。iPhone の実機での表示は確認していません。

## ビルド時に検出される問題

アイコンがない、サイズがマニフェストの記述と違うなど、アプリをインストールできなくなる問題があると、ビルドはエラーになります。スクリーンショット、ショートカット、`share_target`、`file_handlers`、`protocol_handlers` の設定のうち、ブラウザがエラーを出さずに無視するものについては警告を表示します。

## サーバーがレンダリングするページのタグ

フォルダー内のページと Nuxt のすべてのページには、必要なタグが自動で追加されます。それ以外のサーバーがページをレンダリングする場合は、次のタグを `<head>` に書いてください。ここに書いていないアイコンのタグは不要です。ファイル名をもとにブラウザが見つけます。

```html
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
```

SvelteKit は、存在しないファイルへのリンクがあるとエラーになります。そのため、`name` だけの内容でもかまわないので、`static` に `manifest.webmanifest` を置いてください。
