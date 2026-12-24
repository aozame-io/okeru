# オフライン

## 何もしなくても開くもの

- **ビルドで出たファイルのすべて**を、最初に開いたときに残します。そのあとはつながっていても端末から開き、開いたあとで[新しい版を探します](updates.md)
- **5 MB を超えるファイル**は、初めて使ったときに残します。全員にダウンロードさせないためです。再生しただけの動画は、ブラウザが一部ずつ取るので残りません。先に残すには、画面で `fetch('/movie.mp4')` を呼びます
- **それ以外のアドレス**では、次のうち最初に見つかったものを出します。`offline.html`、`200.html`（SvelteKit と Nuxt が作ります）、ページが 1 つだけのアプリなら `index.html`

サーバーがページを描くアプリでは、そのまま配られるフォルダ（`public`、SvelteKit では `static`）に `offline.html` を作ってください。別の名前にするなら `okeru({ offline: 'page.html' })` です。

API の返事、サーバーが描いたページ、よそのサイトのファイルは、下のように書くまで**残りません**。

## API の返事

```ts
// vite.config.ts
import { okeru } from 'okeru/vite';

export default {
  plugins: [
    okeru({
      keep: {
        '/api/articles/*': 'network-first',
        'https://images.example.com/*': { how: 'cache-first', days: 7, entries: 50 },
      },
    }),
  ],
};
```

| 書く言葉                 | 動き                                                                        | 向いているもの               |
| ------------------------ | --------------------------------------------------------------------------- | ---------------------------- |
| `network-first`          | 先に取りに行き、つながらないか 5 秒かかったら、残したものを渡す             | ほとんどの API               |
| `stale-while-revalidate` | 残したものをすぐ渡し、次のために取り直す                                    | 少し古くてもよいもの         |
| `cache-first`            | 1 回だけ取りに行き、そのあと 30 日（`days` で変えられる）は残したものを渡す | 同じアドレスで変わらないもの |

`stale-while-revalidate` では、取り直した返事が前と違っていたことを画面で受け取れます。

```ts
import { onChanged } from 'okeru';

onChanged((url) => {
  console.log(`${url} has changed. Load it again to show it`);
});
```

> [!WARNING]
> ログインのあるアプリでは、残した返事が特定の人のものかもしれず、okeru からは見分けられないことがあります。`keep` を書く前に[ログイン](signing-in.md)を読んでください。

知っておくとよいこと:

- **サービスワーカーが動き出す前に**画面が取りに行ったものは残りません。最初に開いたときはほとんどがそうなので、返事が残るのは 2 回目に開いたときからです
- 残すのは status が 200 の返事だけです。`Cache-Control: no-store` の付いたものは、決して残しません
- よそのサイトの `<img>` には、そのサイトが許していれば `crossorigin` を付けてください。付けないとブラウザが中身を隠すので、毎回取り直すうえに、1 枚が数 MB として数えられます

## サーバーが描くページ

一度見たらまた開けるようにしたいページを書きます。新しいほうから 50 ページが、最長 30 日残ります。

```ts
// vite.config.ts
import { okeru } from 'okeru/vite';

export default { plugins: [okeru({ visited: ['/articles/*'] })] };
```

つながっていれば、いつもサーバーから出ます。つながらないときは、いつ残したものかが `copied` で分かります。

```ts
import { startPwa } from 'okeru';

startPwa().subscribe(({ copied }) => {
  if (copied !== undefined) console.log(`A copy from ${copied.toLocaleString()}`);
});
```

> [!WARNING]
> ここに書くのは、誰が見ても同じページだけにしてください。そうでないページは[ログイン](signing-in.md)を読んでください。

`no-store` の付いたページは、決して残りません。Next.js がリクエストごとに描くページにはこれが付くので、つながらないときには開けません。

## コマンドで書く

Next.js・Astro・hono では、プラグインの代わりにコマンドを使います。書けることは同じです。

```sh
okeru --keep '/api/articles/*=network-first' --visited '/articles/*'
```

`days` や `entries` などは、[自分のスクリプト](reference.md#コマンドで書けない設定)で書きます。
