# 更新

新しい版は、ビルドしたものを置けば出ます。ほかの作業はありません。使う人の画面は、アプリが新しい版を見つけた**あとで**開き直すか読み直したときに、新しくなります。

開いている画面は、その間に新しい版がいくつ出ても、開いたときの版のファイルを使い続けます。入力している途中で勝手に読み直されることはありません。

## 新しい版が来たことを知らせる

新しい版が届くと `ready` が `true` になります。`update()` で読み直して、新しい版にします。

```ts
import { startPwa } from '@okeru/okeru';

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
> `update()` はページを読み直すので、保存していない入力は消えます。勝手に呼ばず、ボタンから呼んでください。

React ではこう書きます。`hono/jsx` でも同じ形です。

```tsx
import { startPwa } from '@okeru/okeru';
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

## いつ探すか

画面を開いたとき、開いている間は 60 分ごと、そして 10 分以上たってから画面に戻ったときです。`startPwa({ every: 10 })` で 10 分ごとになり、`every: 0` なら、開いたときと戻ったときだけになります。

## サーバーが描くページ

つながっていれば、いつもサーバーから出るので、サーバーと同じ新しさです。`ready` は、画面を開いたあとに届いた版のことです。
