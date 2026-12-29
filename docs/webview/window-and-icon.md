# The window and its icon

How the system shows your app, beyond what is in the page.

## How large it is, and where

```ts
import { getWindowBounds, setWindowState } from '@okeru/webview/page';

const { state, x, y, width, height } = await getWindowBounds();
await setWindowState(state === 'maximized' ? 'normal' : 'maximized');
```

| To                                | Use                                                                    |
| --------------------------------- | ---------------------------------------------------------------------- |
| know the size of the page         | `innerWidth` and `innerHeight`, and the event `resize`                 |
| know the size and the place       | `getWindowBounds()`                                                    |
| fill the screen, and go back      | `setWindowState('maximized')` and `setWindowState('normal')`           |
| fill it without a frame           | `setWindowState('fullscreen')`, or `requestFullscreen()` of an element |
| take the window down into the bar | `setWindowState('minimized')`                                          |
| change the size                   | `resizeTo(width, height)` and `resizeBy(x, y)`                         |
| move it                           | `moveTo(x, y)` and `moveBy(x, y)`                                      |

- `state` is one of `normal`, `maximized`, `minimized` and `fullscreen`
- All numbers are CSS pixels on the whole of the screens, with the frame of the window. What `getWindowBounds()` gives is what `resizeTo()` and `moveTo()` take
- The window is there a moment later, for the system moves it. Listen to `resize` instead of asking at once
- `resizeTo()` and `moveTo()` bring a window that fills the screen back to its own size first. A window gets no smaller than 120 pixels, and is not moved to where nobody could reach it
- A page changes only its own window. The others stay as they are
- On Linux, `x`, `y` and `moveTo()` are for X11. Wayland tells no app where its window is
- In a browser, `getWindowBounds()` gives what the browser says of itself, and `setWindowState()` does nothing

None of this needs `--allow`.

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
