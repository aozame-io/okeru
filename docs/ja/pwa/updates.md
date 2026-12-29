# 更新

新しい版は、ビルドしたものを置けば出ます。ほかの作業はありません。使う人の画面は、アプリが新しい版を見つけた**あとで**開き直すか読み直したときに、新しくなります。

開いている画面は、その間に新しい版がいくつ出ても、開いたときの版のファイルを使い続けます。入力している途中で勝手に読み直されることはありません。

## 新しい版が来たことを知らせる

新しい版が届くと `ready` が `true` になります。`update()` で読み直して、新しい版にします。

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
> `update()` はページを読み直すので、保存していない入力は消えます。ボタンから呼んでください。押す人のいない画面には [`reload`](#だれも読み直さない画面) があります。

React ではこう書きます。`hono/jsx` でも同じ形です。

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

Svelte では、`startPwa()` の返すものがそのままストアになります: `$pwa.ready`

サンプルの[メモ](https://github.com/aozame-io/okeru/blob/main/examples/memo/src/App.svelte)は、これを Svelte で書いています。

## だれも読み直さない画面

壁に掛けたままの画面では、だれもボタンを押しません。読み直してよいときを `reload` で答えます。

```ts
import { startPwa } from '@okeru/pwa';

let touched = 0;
addEventListener('pointerdown', () => {
  touched = Date.now();
});

startPwa({ reload: () => Date.now() - touched > 60_000 });
```

新しい版が届くと、okeru はこの関数を 5 秒ごとに呼び、`true` が返ったら 1 回だけ読み直します。Promise を返してもよいので、残したいものは `true` を返す前に保存してください。つながっていないときと、はじめてアプリを開いたときには呼びません。

> [!WARNING]
> 保存していない入力は消えます。だれかが使っているかもしれない間は `false` を返してください。

## いつ探すか

画面を開いたとき、開いている間は 60 分ごと、そして 10 分以上たってから画面に戻ったときです。`startPwa({ every: 10 })` で 10 分ごとになり、`every: 0` なら、開いたときと戻ったときだけになります。

## サーバーが描くページ

つながっていれば、いつもサーバーから出るので、サーバーと同じ新しさです。`ready` は、画面を開いたあとに届いた版のことです。
