# API の返事

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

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
import { onChanged } from '@okeru/pwa';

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
