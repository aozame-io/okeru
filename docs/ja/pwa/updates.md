# 更新

新しいバージョンを公開するには、新しくビルドしたファイルをアップロードするだけです。アプリが新しいバージョンを見つけた**あと**、ユーザーが次にアプリを開いたとき、または再読み込みしたときに切り替わります。

開いているページは、その間に新しいバージョンがいくつ公開されても、開いた時点のバージョンのファイルを使い続けます。入力中に勝手に再読み込みされることはありません。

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

## 更新を確認するタイミング

ページを開いたとき、開いている間は 60 分ごと、そして前回の確認から 10 分以上たってページに戻ったときに確認します。`startPwa({ every: 10 })` と指定すると、確認の間隔が 10 分になります。`every: 0` では、ページを開いたときと戻ったときだけ確認します。

`every`、`reload`、`update()` の使い方は、[設定のしかたの動画](api/config.md)でも説明しています。

## サーバーがレンダリングするページ

オンラインの間は常にサーバーから取得するため、いつでもサーバー側の最新の内容が表示されます。`ready` は、ページを開いたあとに新しいバージョンが届いたことを示します。
