# The window and its icon

How the system shows your app, beyond what is in the page.

## In front of all others

`setAlwaysOnTop(true)` keeps the window in front of those of other apps, also while the person works in them. That suits a timer, a small player or notes. `setAlwaysOnTop(false)` ends it.

```ts
import { setAlwaysOnTop } from '@okeru/webview/page';

document.querySelector('#pin')?.addEventListener('change', (event) => {
  void setAlwaysOnTop((event.target as HTMLInputElement).checked);
});
```

The app has to say that it does so:

```sh
bunx @okeru/webview dist --id io.example.app --allow top
```

- Each window of the app has its own setting, and starts without it. To keep the choice of the person, store it, for example in `localStorage`, and call `setAlwaysOnTop()` when the page starts
- On Linux it works on X11. Wayland leaves it to the person, and the call does nothing
- In a browser it does nothing
