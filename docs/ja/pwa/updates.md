# 更新

新しいバージョンを公開するには、新しくビルドしたファイルをアップロードするだけです。アプリが新しいバージョンを見つけた**あと**、ユーザーが次にアプリを開いたとき、または再読み込みしたときに切り替わります。

開いているページは、その間に新しいバージョンがいくつ公開されても、開いた時点のバージョンのファイルを使い続けます。入力中に勝手に再読み込みされることはありません。必要であれば、[更新の期限](#更新の期限を設定する)を設定できます。

## 新しいバージョンが届いたことを知らせる

新しいバージョンが届くと `ready` が `true` になります。`update()` を呼び出すと、ページを再読み込みして新しいバージョンに切り替えます。

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();
const button = document.querySelector<HTMLButtonElement>('#update')!;

pwa.subscribe(({ ready }) => {
  button.hidden = !ready;
});
button.addEventListener('click', () => {
  pwa.update();
});
```

> [!WARNING]
> `update()` はページを再読み込みするため、保存していない入力内容は失われます。ボタンが押されたときに呼び出してください。ボタンを押す人がいない画面には [`reload`](#操作する人がいない画面) を使います。

React では次のように書きます。`hono/jsx` でも同じです。

```tsx
import { startPwa } from '@okeru/pwa';
import { useSyncExternalStore } from 'react';

const pwa = startPwa();

export function UpdateButton() {
  const ready = useSyncExternalStore(
    pwa.subscribe,
    () => pwa.get().ready,
    () => false,
  );
  return ready ? <button onClick={() => pwa.update()}>Update</button> : null;
}
```

Svelte では、`startPwa()` の戻り値をそのままストアとして使えます。`$pwa.ready` のように参照してください。

サンプルアプリの[メモ](https://github.com/aozame-io/okeru/blob/main/examples/memo/src/App.svelte)に、Svelte での実装例があります。

## 更新の期限を設定する

ユーザーが更新ボタンを押さずにページを開き続けていても、決めた時間が過ぎると、自動で新しいバージョンに切り替えられます。`startPwa()` の `within` に、期限を分単位で指定します。

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa({ every: 10, within: 50 });
const notice = document.querySelector('#notice')!;

pwa.subscribe(({ until }) => {
  notice.textContent =
    until === undefined ? '' : `Updates by itself at ${until.toLocaleTimeString()}`;
});
```

ページが新しいバージョンを見つけた時点から数え、期限になると再読み込みします。`until` は、その予定時刻です。新しいバージョンが届くまでは `undefined` です。`within` を指定しなければ、期限はありません。

> [!WARNING]
> 期限になると、入力中でも再読み込みします。`until` で予定時刻を知らせ、入力内容は保存してください。

再読み込みの直前には `pagehide` イベントが発生します。次のように書くと、入力内容を保存し、再読み込みのあとに復元できます。

```ts
const memo = document.querySelector<HTMLTextAreaElement>('#memo')!;
memo.value = localStorage.getItem('memo') ?? '';
addEventListener('pagehide', () => {
  localStorage.setItem('memo', memo.value);
});
```

`pagehide` の中では、サーバーへの送信のような非同期の処理は、完了を待たずに中断されることがあります。

- **公開してから 1 時間以内に更新したい場合**は、`every` と `within` の合計を 60 分以内にします。`every` は、[新しいバージョンを確認する間隔](#更新を確認するタイミング)です。省略すると 60 分なので、`within: 60` だけでは、公開から最大で約 2 時間かかります。`every: 0` では定期的に確認しないため、この用途には使えません
- 期限の前にさらに新しいバージョンが届いても、期限は延びません。再読み込みすると、その時点で届いている最新のバージョンに切り替わります
- 端末がスリープしている間に期限を過ぎた場合は、ページに戻ったときに再読み込みします。オフラインのときは、オンラインに戻るまで待ちます
- 1 分より短い期限は、1 分として扱います
- `beforeunload` で確認のダイアログを表示するアプリでは、期限になったときにもダイアログが表示されます。ユーザーがキャンセルすると、再読み込みしません
- `every`、`within`、`reload` は、ページのコードで `startPwa()` に渡します。`okeru.config.ts` には書けません

## 操作する人がいない画面

壁に設置したディスプレイなどでは、更新ボタンを押す人がいません。その場合は、再読み込みしてよいかどうかを返す関数を `reload` に渡します。

```ts
import { startPwa } from '@okeru/pwa';

let touched = 0;
addEventListener('pointerdown', () => {
  touched = Date.now();
});

startPwa({ reload: () => Date.now() - touched > 60_000 });
```

新しいバージョンが届くと、okeru はこの関数を 5 秒ごとに呼び出し、`true` が返ると一度だけページを再読み込みします。Promise を返すこともできるので、残しておきたいデータは `true` を返す前に保存してください。オフラインのときと、アプリを初めて開いたときには呼び出しません。

> [!WARNING]
> 保存していない入力内容は失われます。誰かがページを使っている可能性がある間は `false` を返してください。

## 自分の処理で更新を決める

`reload` には、どのような処理でも書けます。たとえば、サーバーに `{ "force": true }` のような JSON を返す API を用意すると、急ぎの修正を公開したときに、サーバー側から更新させることができます。

```ts
import { every, startPwa } from '@okeru/pwa';

let forced = false;
every(60_000, async (signal) => {
  const answer = await fetch('/api/update', { signal, cache: 'no-store' });
  if (!answer.ok) throw new Error(`/api/update: ${answer.status}`);
  forced = (await answer.json()).force === true;
});

startPwa({ every: 5, reload: () => forced });
```

この例では、API を 1 分ごとに、新しいバージョンを 5 分ごとに確認します。API が `force: true` を返し、新しいバージョンも届いていれば、5 秒以内に再読み込みします。API に接続できない間は、最後に受け取った値を使います。

- `reload` は 5 秒ごとに呼び出されるため、その中で直接 API を呼び出すと、リクエストが多くなります。例のように、結果を変数に入れておいてください
- 新しいバージョンをすべてのサーバーに公開し終えてから、`true` を返すようにしてください
- `true` を返し続けると、それ以降も、新しいバージョンが届くたびにすぐ再読み込みします。急ぎの更新が終わったら `false` に戻してください
- `within` と一緒に指定すると、`true` が返ったときと期限になったときの、早いほうで再読み込みします

> [!WARNING]
> `true` を返すと、入力中でも再読み込みします。[入力内容は保存](#更新の期限を設定する)してください。

## 更新を確認するタイミング

ページを開いたとき、開いている間は 60 分ごと、そして前回の確認から 10 分以上たってページに戻ったときに確認します。`startPwa({ every: 10 })` と指定すると、確認の間隔が 10 分になります。`every: 0` では、ページを開いたときと戻ったときだけ確認します。

`every`、`reload`、`update()` の使い方は、[設定のしかたの動画](api/config.md)でも説明しています。

## サーバーがレンダリングするページ

オンラインの間は常にサーバーから取得するため、いつでもサーバー側の最新の内容が表示されます。`ready` は、ページを開いたあとに新しいバージョンが届いたことを示します。
