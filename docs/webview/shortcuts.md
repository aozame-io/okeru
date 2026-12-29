# Keys that work everywhere

Keys that reach the app while another one is in front. For keys inside the window, use `keydown` as on any page, or `key` of a [menu](menus.md).

```ts
import { setShortcuts, showWindow } from '@okeru/webview/page';

const taken = await setShortcuts({ 'CmdOrCtrl+Shift+Space': showWindow });
if (taken.length > 0) console.warn(`Another app has ${taken.join(', ')}`);
```

The app has to say that it uses them:

```sh
bunx @okeru/webview dist --id io.example.app --allow shortcuts
```

- `setShortcuts()` gives back the keys that could not be had, because another app has them or there are no such keys. On macOS it does not learn of all of them ([Is a key free?](#is-a-key-free))
- Calling it again takes the place of the ones before. `setShortcuts({})` gives all of them back
- They also work while the window is hidden ([The tray](tray.md))
- On Linux they work in a window on X11. In one on Wayland, all are refused
- In a browser, all of them come back as not had

Let people change the keys. What is free on your computer may be taken on theirs.

## Is a key free?

`checkShortcut()` says it before you take the key, such as when people choose one in the settings of your app. The keys that your app has now go on working.

```ts
import { checkShortcut } from '@okeru/webview/page';

const state = await checkShortcut('CmdOrCtrl+Shift+K');
if (state === 'taken') console.warn('Another app has this key');
```

| Answer     | What it means                                                                     |
| ---------- | --------------------------------------------------------------------------------- |
| `free`     | no other app has registered it                                                    |
| `taken`    | another app, another window of your app or the system has it                      |
| `unknown`  | nobody is known to have it, but the system does not tell of all. Only on macOS    |
| `unusable` | there is no such key, or there are no such keys here: on Wayland and in a browser |

- A key that this window has already is not `taken`, as `setShortcuts()` could have it again
- **macOS never says `free`.** Many apps can have the same key there, and the system tells of another app only if that app asked to be the only one. The keys of macOS itself, such as the one of Spotlight, are found. Treat `unknown` as "you can try it", and let people change it
- On Windows and Linux, an app that listens to the whole keyboard in its own way is not found either
- No system says which app has a key, so there is no list of them
- The answer is for now. Another app can take the key a moment later, so look at what `setShortcuts()` gives back, too
