# タブを別のウィンドウに切り離す

エディターやブラウザのように、タブをウィンドウの外へドラッグして別のウィンドウにしたり、ほかのウィンドウへ移したりする方法を説明します。タブの見た目はページ側で作成し、ウィンドウの間の移動には `@okeru/webview/page` の関数を使います。

ページはウィンドウごとに独立しているため、要素そのものを別のウィンドウへ移すことはできません。タブの内容をデータとして送り、受け取ったページがタブを作り直します。

## タブを別のウィンドウに送る

`openWindow()` は、アプリのページを新しいウィンドウで開き、`data` を渡します。開いたページは `onSent()` で受け取ります。

```ts
import { onSent, openWindow, sendToWindow } from '@okeru/webview/page';

type Note = { id: string; title: string; text: string; file?: FileSystemFileHandle };
type Message = { note: Note } | { wants: string; to: string };
declare const notes: Map<string, Note>;
declare function add(note: Note): void;
declare function remove(id: string): void;

/** The tab goes away here only when the other window has it. */
export async function give(id: string, hand: (note: Note) => Promise<unknown>): Promise<void> {
  const note = notes.get(id);
  if (note === undefined) return;
  await hand(note);
  remove(id);
}

export const toNewWindow = (id: string, place = {}): Promise<void> =>
  give(id, (note) => openWindow('/', { ...place, data: { note } }));

onSent(async (data) => {
  const message = data as Message;
  if ('note' in message) add(message.note);
  else await give(message.wants, (note) => sendToWindow(message.to, { note }));
});
```

- `data` を指定した `openWindow()` と `sendToWindow()` は、相手の `onSent()` に渡した関数が終わると完了し、その関数が失敗すると失敗します。受け取る前に相手のウィンドウが閉じた場合や、相手のページが 30 秒以内に `onSent()` を呼び出さなかった場合も失敗します。編集中の内容を失わないように、**元のタブは `await` のあとで削除してください**。失敗した場合、`openWindow()` で開いたウィンドウは自動で閉じます
- `onSent()` は、ページがタブを表示できる状態になってから呼び出してください。それより前に届いたデータは、呼び出すまで保管されます
- `data` には、JSON で表せる値を指定します。未保存のテキストやカーソルの位置も含めてください
- `showOpenFilePicker()` や `launchQueue` で得たファイルも `data` に含められます。受け取ったウィンドウでも、そのまま読み込みと保存ができます。フォルダーも含められます。ページから読み取りしかできないものは、受け取ったウィンドウでも読み取り専用です
- `openWindow()` には、[`window.open()`](./window-and-icon.md#複数のウィンドウ) と同じ意味の `left`、`top`、`width`、`height` を指定できます。`window.open()` と違い、クリックなどの操作がなくても開けます

## ドラッグで移す

ウィンドウ内の並べ替えと、ほかのウィンドウへの移動には、Web 標準の `draggable`、`dragstart`、`drop` を使います。すべてのウィンドウの外でタブを放したときだけ、`droppedAt()` を使います。

```ts
import { droppedAt, sendToWindow, windowId } from '@okeru/webview/page';

declare function toNewWindow(id: string, place?: object): Promise<void>;

/** The name is up to you. Other apps do not know it, and do not take the tab for text. */
const TYPE = 'application/x-notes-tab';

export function makeDraggable(tab: HTMLElement, id: string): void {
  tab.draggable = true;
  tab.addEventListener('dragstart', (event) => {
    event.dataTransfer?.setData(TYPE, JSON.stringify({ id, from: windowId() }));
  });
  tab.addEventListener('dragend', async (event) => {
    const place = await droppedAt(event);
    if (place !== undefined) await toNewWindow(id, place);
  });
}

export function takeTabs(bar: HTMLElement): void {
  bar.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types.includes(TYPE)) event.preventDefault();
  });
  bar.addEventListener('drop', async (event) => {
    event.preventDefault();
    const { id, from } = JSON.parse(event.dataTransfer?.getData(TYPE) ?? '{}');
    // The window that has the tab sends it, with its files
    if (from !== windowId()) await sendToWindow(from, { wants: id, to: windowId() });
  });
}
```

- データの種類の名前（`TYPE`）は自由に決められます。独自の名前にすると、ほかのアプリがタブをテキストとして受け取りません
- `droppedAt()` は、`openWindow()` にそのまま渡せる `{ left, top }` を返します。ほかの要素がタブを受け取った場合、アプリのウィンドウの上で放した場合、<kbd>Esc</kbd> で取り消した場合は `undefined` を返します
- `droppedAt()` は、`dragend` の処理の中で、ほかの `await` より先に呼び出してください
- `dragend` が発生するまで、ドラッグ中のタブの要素をページから削除しないでください。削除すると、`dragend` が発生しません

## ドラッグ以外の方法

ドラッグが難しいユーザーのために、メニューやキー操作でも移動できるようにしてください。`appWindows()` は、アプリのすべてのウィンドウとタイトルを返します。

```ts
import { appWindows, onWindowsChanged } from '@okeru/webview/page';

declare function showTargets(windows: readonly { id: string; title: string }[]): void;

const showOthers = async (): Promise<void> => {
  const windows = await appWindows();
  showTargets(windows.filter((one) => !one.isOwn));
};
onWindowsChanged(() => void showOthers());
await showOthers();
```

`onWindowsChanged()` に渡した関数は、ウィンドウが開いたとき、閉じたとき、`document.title` が変わったときに呼び出されます。

## macOS の後ろにあるウィンドウ

macOS では、ほかのウィンドウの後ろにあるウィンドウをクリックすると、最初のクリックはウィンドウを手前に出すだけで、ページには届きません。そのため、後ろのウィンドウのタブは、一度クリックしてからでないとドラッグできません。Safari も同じ動作です。`clickThrough` を指定すると、VS Code と同じように、最初のクリックがページにも届きます。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: { id: 'io.example.app', clickThrough: true },
});
```

指定すると、**後ろにあるウィンドウのボタンも、1 回のクリックで押せるようになります**。ウィンドウを手前に出すつもりのクリックでボタンを押してしまうことがあるため、既定では無効です。Windows と Linux では、指定しなくても最初のクリックがページに届くため、動作は変わりません。

## ウィンドウを閉じるとき

ウィンドウを閉じると、そのページだけにある内容は失われます。ブラウザと同じように、`beforeunload` イベントで `preventDefault()` を呼び出すと、閉じる前にユーザーへ確認します。タブをほかのウィンドウに戻すには、`window.close()` の前に `sendToWindow()` で送ってください。

## 環境による違い

- **Linux の Wayland**: 動作は未確認です。Wayland では、アプリがマウスやウィンドウの位置を知る方法がありません。そのため、`droppedAt()` は `{}` を返し、新しいウィンドウの位置は OS が決めます。また、ウィンドウの外で放したのか、ほかのウィンドウの上で放したのか、<kbd>Esc</kbd> で取り消したのかを区別できず、いずれの場合もウィンドウが開きます。ドラッグ以外の方法も用意してください
- **ほかのアプリがウィンドウに重なっているとき**: 重なっている部分でタブを放すと、下にあるアプリのウィンドウの上で放したとみなし、切り離しません
- **ブラウザ**: `openWindow()` は何もせず、`appWindows()` は空の配列、`droppedAt()` は `undefined` を返します。切り離しの操作を表示するかどうかは、`isInWindow()` で判断できます
