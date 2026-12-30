# ウィンドウの関数

すべて `@okeru/webview/page` から import します。使い方は[ウィンドウとアイコン](../window-and-icon.md)と[タブを別のウィンドウに切り離す](../tabs.md)を参照してください。

## このウィンドウ

### `isInWindow()`

```typescript
function isInWindow(): boolean;
```

ページが、ブラウザではなく okeru のウィンドウで開かれているかどうかを返します。

```ts
import { isInWindow } from '@okeru/webview/page';

document.querySelector<HTMLElement>('#new-window')!.hidden = !isInWindow();
```

### `showWindow()`

```typescript
function showWindow(): Promise<void>;
```

ウィンドウを最前面に表示します。隠したウィンドウや、最小化したウィンドウも再び表示します。

```ts
import { setShortcuts, showWindow } from '@okeru/webview/page';

await setShortcuts({ 'CmdOrCtrl+Shift+Space': () => void showWindow() });
```

### `hideWindow()`

```typescript
function hideWindow(): Promise<void>;
```

ウィンドウを隠します。ページは動作を続けます。[トレイ](../tray.md)から再び表示できるように、`--allow tray` が必要です。

```ts
import { hideWindow } from '@okeru/webview/page';

document.querySelector('#hide')?.addEventListener('click', () => void hideWindow());
```

### `getWindowBounds()`

```typescript
function getWindowBounds(): Promise<WindowBounds>;

type WindowBounds = {
  state: WindowState;
  x: number;
  y: number;
  width: number;
  height: number;
};

type WindowState = 'fullscreen' | 'maximized' | 'minimized' | 'normal';
```

[ウィンドウの大きさと位置](../window-and-icon.md#大きさと位置)を返します。単位は CSS ピクセルで、ウィンドウの枠を含みます。`resizeTo()` と `moveTo()` にそのまま渡せます。ブラウザでは、ブラウザ自身の値を返します。

| 戻り値の項目      | 説明                                                           |
| ----------------- | -------------------------------------------------------------- |
| `state`           | 最大化などの状態                                               |
| `x`、`y`          | 左上の位置。すべての画面を通した座標。Wayland では取得できない |
| `width`、`height` | 幅と高さ                                                       |

```ts
import { getWindowBounds } from '@okeru/webview/page';

const { state, width, height } = await getWindowBounds();
if (state === 'normal') localStorage.setItem('size', JSON.stringify({ width, height }));
```

### `setWindowState()`

```typescript
function setWindowState(state: WindowState): Promise<void>;
```

ウィンドウの状態を変更します。

| `state`        | 動作                                 |
| -------------- | ------------------------------------ |
| `'maximized'`  | 枠を残したまま、画面いっぱいに広げる |
| `'fullscreen'` | 枠のない全画面表示にする             |
| `'minimized'`  | Dock またはタスクバーに最小化する    |
| `'normal'`     | 元の大きさに戻す                     |

```ts
import { getWindowBounds, setWindowState } from '@okeru/webview/page';

document.querySelector('#full')?.addEventListener('click', async () => {
  const { state } = await getWindowBounds();
  await setWindowState(state === 'fullscreen' ? 'normal' : 'fullscreen');
});
```

### `setTitleBarHeight()`

```typescript
function setTitleBarHeight(height: number): Promise<void>;
```

[ページが描画するタイトルバー](../title-bar.md)の高さを、0 から 400 までの CSS ピクセルで指定します。最初は 32 です。閉じるなどのボタンは、その高さの中央に配置されます。`0` を指定すると、ボタンも消えます。

マニフェストの `display_override` に `window-controls-overlay` が必要です。指定していない場合は、何もしません。範囲外の `height` は `TypeError` で失敗します。

```ts
import { setTitleBarHeight } from '@okeru/webview/page';

await setTitleBarHeight(40);
```

### `setAlwaysOnTop()`

```typescript
function setAlwaysOnTop(isWanted: boolean): Promise<void>;
```

`isWanted` に `true` を渡すと、ウィンドウを[ほかのアプリより手前に表示](../window-and-icon.md#常に手前に表示する)し続けます。`false` を渡すと解除します。ウィンドウごとの設定で、開いたときは無効です。`--allow top` が必要です。Wayland では何もしません。

```ts
import { setAlwaysOnTop } from '@okeru/webview/page';

document.querySelector('#pin')?.addEventListener('change', (event) => {
  void setAlwaysOnTop((event.target as HTMLInputElement).checked);
});
```

### `whyReloaded()`

```typescript
function whyReloaded(): Promise<Reloaded | undefined>;

type Reloaded = 'crashed' | 'frozen';
```

okeru がページを[再読み込みした理由](../recovery.md)を返します。クラッシュしたときは `'crashed'`、応答しなくなり、ユーザーが再読み込みを選んだときは `'frozen'` です。通常の起動、ページ自身による再読み込み、ブラウザでは `undefined` を返します。

```ts
import { whyReloaded } from '@okeru/webview/page';

if ((await whyReloaded()) !== undefined) {
  document.querySelector('textarea')!.value = localStorage.getItem('draft') ?? '';
}
```

## 複数のウィンドウ

### `openWindow()`

```typescript
function openWindow(address: string, options?: NewWindow): Promise<string | undefined>;

type NewWindow = {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  data?: unknown;
};
```

アプリのページを別のウィンドウで開き、そのウィンドウの `id` を返します。ブラウザでは何もせず、`undefined` を返します。

| 引数              | 説明                                                                                             | 省略時                                   |
| ----------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| `address`         | 開くページ。`/note.html?id=3` など                                                               | 必須                                     |
| `left`、`top`     | 位置。すべての画面を通した CSS ピクセル                                                          | 同じページのウィンドウを最後に閉じた位置 |
| `width`、`height` | ページの大きさ（CSS ピクセル）                                                                   | 同じページのウィンドウの最後の大きさ     |
| `data`            | 開いたページの [`onSent()`](#onsent) に渡すデータ。JSON で表せる値と、ユーザーが選択したファイル | 何も送らない                             |

`data` を渡した場合は、開いたページが受け取るまで完了しません。受け取る前にウィンドウが閉じると `NotFoundError`、受け取ったページが例外を投げるか、30 秒以内に `onSent()` を呼び出さないと `InvalidStateError` で失敗します。失敗すると、開いたウィンドウは閉じられます。

```ts
import { openWindow } from '@okeru/webview/page';

const id = await openWindow('/note.html', {
  width: 480,
  height: 600,
  data: { title: 'Shopping', text: 'milk' },
});
console.log(id);
```

### `onSent()`

```typescript
function onSent(receiver: (data: unknown) => unknown): () => void;
```

`openWindow()` と `sendToWindow()` で、このウィンドウに送られた `data` を受け取ります。呼び出す前に届いていたものも受け取ります。送ったウィンドウは `receiver` が終わるまで待ち、例外を投げた場合はその内容を受け取ります。もう一度呼び出すと、前の関数と置き換わります。終了するための関数を返します。

```ts
import { onSent } from '@okeru/webview/page';

type Note = { title: string; text: string };
onSent((data) => {
  const { title, text } = data as Note;
  document.title = title;
  document.querySelector('textarea')!.value = text;
});
```

### `sendToWindow()`

```typescript
function sendToWindow(id: string, data: unknown): Promise<void>;
```

指定した `id` のウィンドウに `data` を送り、相手のページが受け取るまで待ちます。`data` に渡せる値と、失敗する条件は [`openWindow()`](#openwindow) と同じです。ブラウザでは必ず `NotFoundError` で失敗します。送ったものを自分のページから消すのは、`await` のあとにしてください。

```ts
import { appWindows, sendToWindow } from '@okeru/webview/page';

export async function handOver(note: { title: string; text: string }): Promise<void> {
  const other = (await appWindows()).find(({ isOwn }) => !isOwn);
  if (other !== undefined) await sendToWindow(other.id, note);
}
```

### `windowId()`

```typescript
function windowId(): string | undefined;
```

`sendToWindow()` に渡す、このウィンドウの id を返します。ブラウザでは `undefined` を返します。

```ts
import { windowId } from '@okeru/webview/page';

const channel = new BroadcastChannel('notes');
channel.postMessage({ sendItTo: windowId() });
```

### `appWindows()`

```typescript
function appWindows(): Promise<AppWindow[]>;

type AppWindow = {
  id: string;
  title: string;
  isOwn: boolean;
};
```

アプリのすべてのウィンドウを返します。ブラウザでは空の配列を返します。

| 項目    | 説明                          |
| ------- | ----------------------------- |
| `id`    | `sendToWindow()` に渡す id    |
| `title` | そのページの `document.title` |
| `isOwn` | このウィンドウかどうか        |

```ts
import { appWindows } from '@okeru/webview/page';

const others = (await appWindows()).filter(({ isOwn }) => !isOwn);
console.log(others.map(({ title }) => title));
```

### `onWindowsChanged()`

```typescript
function onWindowsChanged(listener: (windows: AppWindow[]) => void): () => void;
```

ウィンドウが開いたとき、閉じたとき、タイトルが変わったときに、[`appWindows()`](#appwindows) と同じ配列を `listener` に渡します。登録した時点では呼び出されません。終了するための関数を返します。

```ts
import { onWindowsChanged } from '@okeru/webview/page';

const stop = onWindowsChanged((windows) => {
  document.querySelector('#count')!.textContent = `${windows.length} windows`;
});
```

### `droppedAt()`

```typescript
function droppedAt(event: DragEvent): Promise<DroppedAt | undefined>;

type DroppedAt = {
  left?: number;
  top?: number;
};
```

`dragend` の `event` を渡すと、アプリのすべてのウィンドウの外で[タブを放した位置](../tabs.md#ドラッグで移す)を返します。`left` と `top` は、`openWindow()` にそのまま渡せます。ほかの `await` より先に呼び出してください。

新しいウィンドウにする必要がない場合は、`undefined` を返します。ほかのウィンドウが受け取った場合、ウィンドウの上で放した場合、<kbd>Esc</kbd> で取り消した場合、ブラウザの場合です。位置を取得できない Wayland では、`left` と `top` が含まれません。

```ts
import { droppedAt, openWindow } from '@okeru/webview/page';

document.querySelector<HTMLElement>('#tab')?.addEventListener('dragend', async (event) => {
  const place = await droppedAt(event);
  if (place !== undefined) await openWindow('/note.html', place);
});
```
