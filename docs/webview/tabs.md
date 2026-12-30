# Tabs that become windows

In an editor or a browser, a tab can be dragged out of its window and becomes a window of its own, and dragged into another window it goes there. This page shows how to build that. What the tabs look like is up to your page. Moving them between windows is done with functions of `@okeru/webview/page`.

Each window has a page of its own, so an element cannot go from one to another. Your page sends what is in the tab, and the other page makes a tab of it.

## Send a tab to another window

`openWindow()` opens a page of the app and gives it `data`. The page there gets it with `onSent()`:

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

- `openWindow()` with `data`, and `sendToWindow()`, are done when the function in `onSent()` is done, and fail when it fails. They also fail when that window closes first, or when its page does not call `onSent()` within 30 seconds. So **remove the tab only after `await`**, and nothing that was written is lost. A window that `openWindow()` opened for it is closed again when it fails
- Call `onSent()` when your page can show a tab. What was sent before then waits for it
- `data` is what JSON can hold. Put in what is not saved yet, too, such as the text and the place of the cursor
- Files from `showOpenFilePicker()` or `launchQueue` can be in `data`. The other window can go on to read and save them. A folder can be too. What the page may only read stays so in the other window
- `openWindow()` takes `left`, `top`, `width` and `height`, as [`window.open()`](./window-and-icon.md#more-than-one-window) does. Unlike `window.open()`, it also works when nobody has clicked

## Drag a tab

Within one window and from one to another, dragging is that of the web: `draggable`, `dragstart` and `drop`. Only for a tab that was let go outside of all windows there is `droppedAt()`:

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

- The name of the kind of data (`TYPE`) is up to you. With one of your own, no other app takes the tab for text
- `droppedAt()` gives `{ left, top }` for `openWindow()`. It gives `undefined` when the tab is to stay: an element took it, it was let go over a window of the app, or the person pressed <kbd>Esc</kbd>
- Call it in `dragend` before any other `await`
- Leave the tab in the page until `dragend`. Without its element, the page does not get that event

## Without the mouse

Dragging is not for everybody, so also offer the move in a menu or with a key. `appWindows()` has all windows with their titles:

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

`onWindowsChanged()` tells when a window opens, closes, or has another `document.title`.

## Windows behind another one, on macOS

On macOS, a click into a window that is behind another one only brings that window to the front. The page does not get it, so a tab there can be dragged only after a click. Safari does the same. With `clickThrough`, as in VS Code, the page gets that first click, too:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: { id: 'io.example.app', clickThrough: true },
});
```

Buttons in a window behind another one are then pressed with that one click as well, also by somebody who only wanted to bring the window to the front. So it is off unless you say so. On Windows and Linux nothing changes, as pages there always get that click.

## When a window closes

What is only in that window is gone with it. As in a browser, a page that listens to `beforeunload` and calls `preventDefault()` has the person asked first. To take tabs back, send them to another window with `sendToWindow()` before `window.close()`.

## What differs

- **Wayland (Linux)**, where we have not tried this yet, tells no app where the mouse or its windows are. `droppedAt()` then gives `{}`, and the system chooses the place of the new window. It also cannot tell a tab that was let go over one of your windows, or given up with <kbd>Esc</kbd>, from one that was let go outside: in all of these a window opens. So the way without the mouse matters there
- **Another app in front of your window**: a tab that is let go there stays, as your window is still below
- **In a browser**, `openWindow()` does nothing, `appWindows()` gives nothing, and `droppedAt()` gives `undefined`. `isInWindow()` tells you whether to offer the move at all
