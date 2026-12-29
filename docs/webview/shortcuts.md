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

- `setShortcuts()` gives back the keys that could not be had, because another app has them or there are no such keys
- Calling it again takes the place of the ones before. `setShortcuts({})` gives all of them back
- They also work while the window is hidden ([The tray](tray.md))
- On Linux they work on X11. Wayland has no way for them, and all are refused
- In a browser, all of them come back as not had

Let people change the keys. What is free on your computer may be taken on theirs.
