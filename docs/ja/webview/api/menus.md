# メニューとショートカットの関数

すべて `@okeru/webview/page` から import します。特に説明がないものは、ブラウザでは何もしません。

## メニューとアイコン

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

ウィンドウの[メニュー](../menus.md)を設定します。macOS では、画面の上部に表示されます。`menus` には、`items` を持つ項目を並べます。前に設定したメニューは置き換わります。

| 項目       | 説明                                                            | 省略時                      |
| ---------- | --------------------------------------------------------------- | --------------------------- |
| `label`    | 表示する文字列                                                  | `role` に応じた英語の文字列 |
| `key`      | ショートカットキー。`CmdOrCtrl+N` など                          | なし                        |
| `role`     | `copy` など、OS が用意している動作                              | `onClick` の処理を実行する  |
| `checked`  | `true` でチェックを表示し、`false` でチェックの場所だけを空ける | どちらも表示しない          |
| `disabled` | `true` にすると、灰色で表示され、選べなくなる                   | 選べる                      |
| `items`    | サブメニューの項目                                              | なし                        |
| `onClick`  | 選ばれたときの処理                                              | 何もしない                  |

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

クリックした位置に、[OS のメニュー](../menus.md#右クリックメニュー)を表示します。`event` には `contextmenu` か `click` のイベントを渡します。`items` の書き方は [`setMenu()`](#setmenu) と同じです。項目が選ばれたかどうかにかかわらず、メニューが閉じると完了します。ブラウザでは、ブラウザのメニューが開きます。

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

時計の近くにある[トレイ](../tray.md)に、アイコンを表示します。前に表示したアイコンは置き換わり、`null` を渡すと削除します。`--allow tray` が必要です。

| `tray` の項目 | 説明                                                                                     | 省略時           |
| ------------- | ---------------------------------------------------------------------------------------- | ---------------- |
| `tooltip`     | マウスポインターを重ねたときに表示する文字列                                             | `document.title` |
| `icon`        | アプリに含まれる PNG 画像のパス。`/tray.png` など                                        | アプリのアイコン |
| `isTemplate`  | macOS で `true` にすると、画像を黒一色の図形として扱い、ほかのアイコンと同じ色で表示する | `false`          |
| `items`       | メニューの項目。書き方は [`setMenu()`](#setmenu) と同じ                                  | メニューなし     |
| `staysOpen`   | [`setWhenClosed('tray')`](#setwhenclosed) の以前の書き方                                 | `false`          |
| `onClick`     | クリックされたときの処理。Linux ではメニューが開くため、呼び出されない                   | 何もしない       |

`libayatana-appindicator3-1` のない Linux では失敗します。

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

[最後のウィンドウを閉じたときの動作](../closing.md)を設定します。呼び出さない場合は `'quit'` です。

| `what`   | 動作                                                                                 |
| -------- | ------------------------------------------------------------------------------------ |
| `'quit'` | アプリを終了する                                                                     |
| `'dock'` | アプリを終了せず、Dock に残す。Windows と Linux では、タスクバーに最小化する         |
| `'tray'` | アプリを終了せず、トレイだけに残す。`--allow tray` と [`setTray()`](#settray) が必要 |

```ts
import { setWhenClosed } from '@okeru/webview/page';

await setWhenClosed('dock');
```

### `setProgress()`

```typescript
function setProgress(part: number | null): Promise<void>;
```

アプリのアイコンに[進み具合](../window-and-icon.md#アイコンの数字と進み具合)を表示します。`part` は 0 から 1 までの数値で、`null` を渡すと消えます。`--allow badge` が必要です。`NaN` のように数値として扱えない `part` は、`TypeError` で失敗します。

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

## グローバルショートカット

### `setShortcuts()`

```typescript
function setShortcuts(shortcuts: Readonly<Record<string, () => void>>): Promise<string[]>;
```

[ほかのアプリを使っている間も有効なショートカット](../shortcuts.md)を登録します。`shortcuts` には、キーと実行する関数の組を渡します。前に登録したものは置き換わり、`{}` を渡すとすべて解除されます。ほかのアプリが使っているなどの理由で登録できなかったキーを、配列で返します。ブラウザでは、すべてのキーが返ります。`--allow shortcuts` が必要です。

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

[`key` が空いているか](../shortcuts.md#キーが空いているか調べる)を、登録せずに調べます。このウィンドウがすでに登録しているキーは、`'taken'` になりません。`--allow shortcuts` が必要です。

| 戻り値       | 意味                                                             |
| ------------ | ---------------------------------------------------------------- |
| `'free'`     | ほかのアプリは使っていない。macOS では返らない                   |
| `'taken'`    | ほかのアプリか OS が使っている                                   |
| `'unknown'`  | 使っているアプリは見つからないが、macOS ではすべてを調べられない |
| `'unusable'` | 存在しないキー。Wayland とブラウザでは常にこの値になる           |

```ts
import { checkShortcut } from '@okeru/webview/page';

const state = await checkShortcut('CmdOrCtrl+Shift+K');
if (state === 'taken') console.warn('Another app has this key');
```

## OS への登録

### `opensAtLogin()`

```typescript
function opensAtLogin(): Promise<boolean>;
```

[ログイン時の自動起動](../login.md)が有効かどうかを返します。ブラウザでは `false` を返します。`--allow login` が必要です。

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

`isWanted` に `true` を渡すと、ログイン時の自動起動を有効にします。`false` で無効に戻します。先にユーザーの同意を得てください。`hidden` を `true` にすると、ウィンドウを表示せずに起動します（省略時は `false`）。この場合は、[トレイ](#settray)からウィンドウを開けるようにしてください。`--allow login` が必要です。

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

[ターミナルからアプリを開くコマンド](../command.md)が有効かどうかを返します。ブラウザでは `false` を返します。ビルドのオプション `command` が必要で、指定していない場合は `NotAllowedError` で失敗します。

```ts
import { hasCommand } from '@okeru/webview/page';

document.querySelector<HTMLInputElement>('#command')!.checked = await hasCommand();
```

### `setCommand()`

```typescript
function setCommand(isWanted: boolean): Promise<void>;
```

`isWanted` に `true` を渡すと、ターミナルからアプリを開くコマンドを有効にします。`false` で無効に戻します。[`hasCommand()`](#hascommand) と同じく、`command` の指定が必要です。

| エラー                     | 発生する条件                                       |
| -------------------------- | -------------------------------------------------- |
| `InvalidModificationError` | 同じ名前のコマンドがすでにある                     |
| `AbortError`               | macOS のパスワード入力を、ユーザーがキャンセルした |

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

ユーザーが権限を変更できる、[OS の設定画面](../permissions.md#os-の設定画面を開く)を開きます。`what` には、`allow` に指定した権限の名前を渡します。指定していない権限を渡すと、`NotAllowedError` で失敗します。該当する設定画面がない場合と、ブラウザでは、`false` を返します。

```ts
import { openSettings } from '@okeru/webview/page';

document.querySelector('#allow')?.addEventListener('click', () => void openSettings('camera'));
```

### `showErrorLog()`

```typescript
function showErrorLog(): Promise<boolean>;
```

[エラーのログ](../error-log.md)のファイルを、Finder やエクスプローラーなどで表示します。まだログがない場合と、ブラウザでは、`false` を返します。ビルドのオプション `errorLog` が必要で、指定していない場合は `NotAllowedError` で失敗します。

```ts
import { showErrorLog } from '@okeru/webview/page';

document.querySelector('#report')?.addEventListener('click', async () => {
  if (!(await showErrorLog())) console.log('Nothing went wrong so far');
});
```
