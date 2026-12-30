# Functions for windows

All come from `@okeru/webview/page`. The guides are [The window and its icon](../window-and-icon.md) and [Tabs that become windows](../tabs.md).

## This window

### `isInWindow()`

```typescript
function isInWindow(): boolean;
```

Whether the page is in a window of okeru, and not in a browser.

```ts
import { isInWindow } from '@okeru/webview/page';

document.querySelector<HTMLElement>('#new-window')!.hidden = !isInWindow();
```

### `showWindow()`

```typescript
function showWindow(): Promise<void>;
```

Brings the window to the front, also one that is hidden or minimized.

```ts
import { setShortcuts, showWindow } from '@okeru/webview/page';

await setShortcuts({ 'CmdOrCtrl+Shift+Space': () => void showWindow() });
```

### `hideWindow()`

```typescript
function hideWindow(): Promise<void>;
```

Hides the window. The page goes on. Needs `--allow tray`, for [the tray](../tray.md) is the way back.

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

[How large the window is, and where](../window-and-icon.md#how-large-it-is-and-where). All are CSS pixels, with the frame of the window, so `resizeTo()` and `moveTo()` take them. In a browser, it is what the browser says of itself.

| What it gives     | What it is                                                                |
| ----------------- | ------------------------------------------------------------------------- |
| `state`           | how it fills the screen                                                   |
| `x`, `y`          | where its top left is, on the whole of the screens. Wayland does not tell |
| `width`, `height` | its size                                                                  |

```ts
import { getWindowBounds } from '@okeru/webview/page';

const { state, width, height } = await getWindowBounds();
if (state === 'normal') localStorage.setItem('size', JSON.stringify({ width, height }));
```

### `setWindowState()`

```typescript
function setWindowState(state: WindowState): Promise<void>;
```

Changes how the window fills the screen.

| `state`        | What happens                              |
| -------------- | ----------------------------------------- |
| `'maximized'`  | it fills the screen, with its frame       |
| `'fullscreen'` | it fills the screen without its frame     |
| `'minimized'`  | it goes down into the Dock or the taskbar |
| `'normal'`     | it goes back to its own size              |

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

How high [the bar that the page paints](../title-bar.md) is, in CSS pixels from 0 to 400. It is 32 at first. The buttons to close the window and the others lie in its middle, and `0` takes them away.

It needs `window-controls-overlay` in the `display_override` of the manifest. Without that it does nothing. Another `height` fails with a `TypeError`.

```ts
import { setTitleBarHeight } from '@okeru/webview/page';

await setTitleBarHeight(40);
```

### `setAlwaysOnTop()`

```typescript
function setAlwaysOnTop(isWanted: boolean): Promise<void>;
```

With `isWanted`, the window stays [in front of those of other apps](../window-and-icon.md#in-front-of-all-others), until it is called with `false`. Each window starts without it. Needs `--allow top`. On Wayland it does nothing.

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

Why okeru has [loaded the page again](../recovery.md): `'crashed'`, or `'frozen'` when it did not respond and the person chose to reload it. Otherwise it is `undefined`, also when the page has reloaded itself, and in a browser.

```ts
import { whyReloaded } from '@okeru/webview/page';

if ((await whyReloaded()) !== undefined) {
  document.querySelector('textarea')!.value = localStorage.getItem('draft') ?? '';
}
```

## Several windows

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

Opens a page of the app in another window, and gives the `id` of that window. In a browser it does nothing and gives `undefined`.

| Argument          | What it is                                                                                                    | When left out                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `address`         | the page, such as `/note.html?id=3`                                                                           | required                            |
| `left`, `top`     | where it is, in CSS pixels on the whole of the screens                                                        | where such a window was closed last |
| `width`, `height` | how large the page in it is, in CSS pixels                                                                    | as large as such a window was last  |
| `data`            | what the page there gets with [`onSent()`](#onsent): what JSON can hold, and files that the person has chosen | nothing is sent                     |

With `data`, it is done only when the page there has it. It fails with a `NotFoundError` when that window closes first, and with an `InvalidStateError` when the page there throws or does not call `onSent()` within 30 seconds. The new window is closed again then.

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

Gets what `openWindow()` and `sendToWindow()` send to this window, also what came before this was called. The other window waits until the `receiver` is done, and hears of it when it throws. A second call takes the place of the first. Gives the function that ends it.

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

Sends `data` to the window with this `id`, and waits until the page there has it. `data` can be the same as for [`openWindow()`](#openwindow), and it fails in the same cases. In a browser it always fails, with a `NotFoundError`. So take away your own only after `await`.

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

The id of this window, for `sendToWindow()`. `undefined` in a browser.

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

All windows of the app. In a browser the list is empty.

| Of each window | What it is                       |
| -------------- | -------------------------------- |
| `id`           | for `sendToWindow()`             |
| `title`        | the `document.title` of its page |
| `isOwn`        | whether it is this one           |

```ts
import { appWindows } from '@okeru/webview/page';

const others = (await appWindows()).filter(({ isOwn }) => !isOwn);
console.log(others.map(({ title }) => title));
```

### `onWindowsChanged()`

```typescript
function onWindowsChanged(listener: (windows: AppWindow[]) => void): () => void;
```

Calls the `listener` with all windows, as [`appWindows()`](#appwindows) gives them, when one opens, closes or has another title. It is not called at once. Gives the function that ends it.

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

For the `event` of `dragend`: where the person has let go of [a tab](../tabs.md#drag-a-tab) outside of all windows of the app. Hand `left` and `top` on to `openWindow()`. Call it before any other `await`.

It gives `undefined` when the tab is not to become a window: another window took it, it was let go over a window, the person pressed <kbd>Esc</kbd>, or it is a browser. On Wayland, which does not tell the place, both are left out.

```ts
import { droppedAt, openWindow } from '@okeru/webview/page';

document.querySelector<HTMLElement>('#tab')?.addEventListener('dragend', async (event) => {
  const place = await droppedAt(event);
  if (place !== undefined) await openWindow('/note.html', place);
});
```
