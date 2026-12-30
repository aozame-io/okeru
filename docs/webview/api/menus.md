# Functions for menus and keys

All come from `@okeru/webview/page`. In a browser they do nothing, unless it says something else below.

## Menus and the icon

### `setMenu()`

```typescript
function setMenu(menus: readonly MenuLine[]): Promise<void>;

type MenuLine = {
  label?: string;
  key?: string;
  role?:
    | 'close'
    | 'copy'
    | 'cut'
    | 'find'
    | 'fullscreen'
    | 'minimize'
    | 'paste'
    | 'quit'
    | 'redo'
    | 'selectAll'
    | 'separator'
    | 'undo';
  checked?: boolean;
  disabled?: boolean;
  items?: readonly MenuLine[];
  onClick?: () => void;
};
```

Puts up [the menus](../menus.md) of the window, or on macOS those at the top of the screen. Each of `menus` is an entry with `items`. They take the place of the ones before.

| Of each entry | What it is                                          | When left out                       |
| ------------- | --------------------------------------------------- | ----------------------------------- |
| `label`       | what it says                                        | the words of its `role`, in English |
| `key`         | the key for it, such as `CmdOrCtrl+N`               | none                                |
| `role`        | the system does it itself, such as `copy`           | `onClick` says what happens         |
| `checked`     | `true` shows a mark, `false` leaves a place for one | neither                             |
| `disabled`    | `true` makes it grey, and nobody can choose it      | it can be chosen                    |
| `items`       | the entries of the menu in it                       | it has none                         |
| `onClick`     | what happens                                        | nothing                             |

```ts
import { setMenu } from '@okeru/webview/page';

await setMenu([
  {
    label: 'File',
    items: [
      { label: 'Reload', key: 'CmdOrCtrl+R', onClick: () => location.reload() },
      { role: 'separator' },
      { role: 'quit' },
    ],
  },
]);
```

### `showContextMenu()`

```typescript
function showContextMenu(event: MouseEvent, items: readonly MenuLine[]): Promise<void>;
```

Opens [a menu of the system](../menus.md#the-right-click-menu) where the person has clicked. `event` is that of `contextmenu` or `click`, and `items` are written as in [`setMenu()`](#setmenu). It is done when the menu is closed, whether something was chosen or not. In a browser, the menu of the browser opens instead.

```ts
import { showContextMenu } from '@okeru/webview/page';

document.querySelector<HTMLElement>('#row')?.addEventListener('contextmenu', (event) => {
  void showContextMenu(event, [{ role: 'copy' }, { label: 'Print', onClick: () => print() }]);
});
```

### `setTray()`

```typescript
function setTray(tray: Tray | null): Promise<void>;

type Tray = {
  tooltip?: string;
  icon?: string;
  isTemplate?: boolean;
  items?: readonly MenuLine[];
  staysOpen?: boolean;
  onClick?: () => void;
};
```

Puts a picture into [the tray](../tray.md), beside the clock. It takes the place of the one before, and `null` takes it away. Needs `--allow tray`.

| Of `tray`    | What it is                                                                       | When left out       |
| ------------ | -------------------------------------------------------------------------------- | ------------------- |
| `tooltip`    | shown when the mouse is on the picture                                           | `document.title`    |
| `icon`       | the way to a PNG in the app, such as `/tray.png`                                 | the icon of the app |
| `isTemplate` | on macOS: `true` for a form in black, which gets the colour that the others have | `false`             |
| `items`      | the entries of its menu, as in [`setMenu()`](#setmenu)                           | no menu             |
| `staysOpen`  | the older way to write [`setWhenClosed('tray')`](#setwhenclosed)                 | `false`             |
| `onClick`    | what happens on a click. Not on Linux, where a click opens the menu              | nothing more        |

On a Linux without `libayatana-appindicator3-1` it fails.

```ts
import { setTray, showWindow } from '@okeru/webview/page';

await setTray({
  tooltip: 'Notes',
  items: [{ label: 'Open', onClick: showWindow }, { role: 'quit' }],
});
```

### `setWhenClosed()`

```typescript
function setWhenClosed(what: WhenClosed): Promise<void>;

type WhenClosed = 'dock' | 'quit' | 'tray';
```

What happens [when the person closes the last window](../closing.md). Without a call, it is `'quit'`.

| `what`   | What happens                                                                                    |
| -------- | ----------------------------------------------------------------------------------------------- |
| `'quit'` | the app ends                                                                                    |
| `'dock'` | the app goes on, in the Dock or minimized in the taskbar                                        |
| `'tray'` | the app goes on, and is seen only in the tray. Needs `--allow tray` and [`setTray()`](#settray) |

```ts
import { setWhenClosed } from '@okeru/webview/page';

await setWhenClosed('dock');
```

### `setProgress()`

```typescript
function setProgress(part: number | null): Promise<void>;
```

Shows [how far something has come](../window-and-icon.md#a-number-and-a-bar-on-the-icon) on the icon of the app. `part` goes from 0 to 1, and `null` takes the bar away. Needs `--allow badge`. A `part` that is no number, such as `NaN`, fails with a `TypeError`.

```ts
import { setProgress } from '@okeru/webview/page';

export async function sendAll(files: readonly File[]): Promise<void> {
  for (const [at, file] of files.entries()) {
    await fetch('/api/files', { method: 'POST', body: file });
    await setProgress((at + 1) / files.length);
  }
  await setProgress(null);
}
```

## Keys that work everywhere

### `setShortcuts()`

```typescript
function setShortcuts(shortcuts: Readonly<Record<string, () => void>>): Promise<string[]>;
```

Sets [keys that work while other apps are in front](../shortcuts.md), each with what it does. They take the place of the ones before, and `{}` gives all of them back. It gives the keys of `shortcuts` that could not be had: other apps have them, or there are no such keys. In a browser, those are all. Needs `--allow shortcuts`.

```ts
import { setShortcuts, showWindow } from '@okeru/webview/page';

const missing = await setShortcuts({ 'CmdOrCtrl+Shift+Space': showWindow });
if (missing.length > 0) console.warn(`Not available: ${missing.join(', ')}`);
```

### `checkShortcut()`

```typescript
function checkShortcut(key: string): Promise<KeyState>;

type KeyState = 'free' | 'taken' | 'unknown' | 'unusable';
```

Whether [the `key` is free](../shortcuts.md#is-a-key-free), without taking it. A key that this window has already is not `'taken'`. Needs `--allow shortcuts`.

| What it gives | What it means                                              |
| ------------- | ---------------------------------------------------------- |
| `'free'`      | no other app has it. A Mac never says so                   |
| `'taken'`     | another app or the system has it                           |
| `'unknown'`   | nobody is known to have it, but macOS does not tell of all |
| `'unusable'`  | there is no such key, or it is Wayland or a browser        |

```ts
import { checkShortcut } from '@okeru/webview/page';

const state = await checkShortcut('CmdOrCtrl+Shift+K');
if (state === 'taken') console.warn('Another app has this key');
```

## The app in the system

### `opensAtLogin()`

```typescript
function opensAtLogin(): Promise<boolean>;
```

Whether the app [opens when the person logs in](../login.md). `false` in a browser. Needs `--allow login`.

```ts
import { opensAtLogin } from '@okeru/webview/page';

document.querySelector<HTMLInputElement>('#at-login')!.checked = await opensAtLogin();
```

### `setOpensAtLogin()`

```typescript
function setOpensAtLogin(
  isWanted: boolean,
  options?: {
    hidden?: boolean;
  },
): Promise<void>;
```

With `isWanted`, the app opens when the person logs in. `false` takes it out again. Ask the person first. With `hidden`, the window is not shown then (`false` when left out), so give the app [a tray](#settray). Needs `--allow login`.

```ts
import { setOpensAtLogin } from '@okeru/webview/page';

document.querySelector('#at-login')?.addEventListener('change', (event) => {
  void setOpensAtLogin((event.target as HTMLInputElement).checked, { hidden: true });
});
```

### `hasCommand()`

```typescript
function hasCommand(): Promise<boolean>;
```

Whether a terminal finds the app by [its command](../command.md). `false` in a browser. Needs `command` in the options of the build, and fails with a `NotAllowedError` without it.

```ts
import { hasCommand } from '@okeru/webview/page';

document.querySelector<HTMLInputElement>('#command')!.checked = await hasCommand();
```

### `setCommand()`

```typescript
function setCommand(isWanted: boolean): Promise<void>;
```

With `isWanted`, a terminal finds the app by its command. `false` takes the command away. Needs `command`, as [`hasCommand()`](#hascommand) does.

| It fails with              | When                                                       |
| -------------------------- | ---------------------------------------------------------- |
| `InvalidModificationError` | another command has the name already                       |
| `AbortError`               | the person has cancelled the password that macOS asked for |

```ts
import { setCommand } from '@okeru/webview/page';

document.querySelector('#add-command')?.addEventListener('click', async () => {
  try {
    await setCommand(true);
  } catch (error) {
    if ((error as Error).name !== 'AbortError') throw error;
  }
});
```

### `openSettings()`

```typescript
function openSettings(what: Allowable): Promise<boolean>;

type Allowable =
  | 'any-command'
  | 'apps'
  | 'awake'
  | 'badge'
  | 'bluetooth'
  | 'camera'
  | 'clipboard'
  | 'device'
  | 'files'
  | 'identity'
  | 'idle'
  | 'load'
  | 'location'
  | 'login'
  | 'microphone'
  | 'network'
  | 'notifications'
  | 'paste'
  | 'power'
  | 'screen'
  | 'secrets'
  | 'shortcuts'
  | 'threads'
  | 'top'
  | 'transparent'
  | 'tray'
  | 'usb';
```

Opens [the page of the system's settings](../permissions.md#open-the-settings-of-the-system) where the person allows something. `what` is a name from `allow`, and the app has to have it there, or it fails with a `NotAllowedError`. It gives `false` where there is no such page, and in a browser.

```ts
import { openSettings } from '@okeru/webview/page';

document.querySelector('#allow')?.addEventListener('click', () => void openSettings('camera'));
```

### `showErrorLog()`

```typescript
function showErrorLog(): Promise<boolean>;
```

Shows the file of [the error log](../error-log.md) in the Finder, in Explorer or in the file manager. Gives `false` when there is none yet, and in a browser. Needs `errorLog` in the options of the build, and fails with a `NotAllowedError` without it.

```ts
import { showErrorLog } from '@okeru/webview/page';

document.querySelector('#report')?.addEventListener('click', async () => {
  if (!(await showErrorLog())) console.log('Nothing went wrong so far');
});
```
