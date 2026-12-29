# サーバーがレンダリングするページ

一度表示したページをオフラインでも開けるようにするには、`visited` に対象の URL を指定します。新しいものから 50 ページを、最長 30 日間キャッシュします。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru({ visited: ['/articles/*'] })] };
```

コマンドラインでは `okeru --visited '/articles/*'` と指定します。オンラインのときは、常にサーバーからページを取得します。オフラインのときは、表示しているページがいつキャッシュされたものかを `copied` で確認できます。

```ts
import { startPwa } from '@okeru/pwa';

startPwa().subscribe(({ copied }) => {
  if (copied !== undefined) console.log(`A copy from ${copied.toLocaleString()}`);
});
```

> [!WARNING]
> 指定するのは、誰が見ても同じ内容のページだけにしてください。それ以外のページについては[ログアウトと個人データ](signing-in.md)を読んでください。

`no-store` が付いたページはキャッシュされません。Next.js がリクエストごとにレンダリングするページには `no-store` が付くため、オフラインでは開けません。
