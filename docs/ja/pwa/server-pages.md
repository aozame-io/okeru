# サーバーが描くページ

一度見たらまた開けるようにしたいページを書きます。新しいほうから 50 ページが、最長 30 日残ります。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru({ visited: ['/articles/*'] })] };
```

つながっていれば、いつもサーバーから出ます。つながらないときは、いつ残したものかが `copied` で分かります。

```ts
import { startPwa } from '@okeru/pwa';

startPwa().subscribe(({ copied }) => {
  if (copied !== undefined) console.log(`A copy from ${copied.toLocaleString()}`);
});
```

> [!WARNING]
> ここに書くのは、誰が見ても同じページだけにしてください。そうでないページは[ログイン](signing-in.md)を読んでください。

`no-store` の付いたページは、決して残りません。Next.js がリクエストごとに描くページにはこれが付くので、つながらないときには開けません。
