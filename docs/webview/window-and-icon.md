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

## More than one window

`window.open()` opens another window for a page of the app. The size and the place are said as on any page:

```ts
window.open('/settings.html', '', 'width=480,height=600,left=100,top=80');
```

- The size is that of the page in the window, and the place is one on the whole of the screens. Both are CSS pixels
- Without them, the window opens where one with the same page was closed last, and in the same size. The windows of each page (`/settings.html`, whatever follows after `?` or `#`) have a place of their own
- While a window with the same page is open, the next one lies a little beside it, in the same size. When the whole app is closed, the one that was opened first says where the page opens the next time
- `window.open()` gives `null`, and the new window has no `opener`

To give the new window something, such as a tab with what was written in it, see [Tabs that become windows](./tabs.md).

Windows tell each other things with a [`BroadcastChannel`](https://developer.mozilla.org/docs/Web/API/BroadcastChannel). A message goes to all other windows of the app that listen, and not to the one that sent it:

```ts
const channel = new BroadcastChannel('notes');

export const tellOthers = (id: string): void => channel.postMessage({ changed: id });
channel.addEventListener('message', ({ data }) => {
  console.log('changed in another window:', data.changed);
});
```

On Windows, an app that is opened a second time runs a second time, and the two do not hear each other. Windows that `window.open()` opened belong to one app.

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

## A number and a bar on the icon

The icon of the app in the Dock or the taskbar can have a number on it (a badge), such as that of unread messages, and a bar that shows how far something has come. The badge has the names that it has on the web, those of the [Badging API](https://developer.mozilla.org/docs/Web/API/Badging_API).

```ts
import { setProgress } from '@okeru/webview/page';

await navigator.setAppBadge(5); // a number
await navigator.setAppBadge(); // a mark without one
await navigator.clearAppBadge();

await setProgress(0.4); // from 0 to 1
await setProgress(null); // takes it away
```

The app has to say that it does so, with `--allow badge`. Without it, there is no `navigator.setAppBadge()`.

|                       | macOS           | Windows             | Linux                                                       |
| --------------------- | --------------- | ------------------- | ----------------------------------------------------------- |
| Where                 | the Dock        | the taskbar         | the dock of Ubuntu, Dash to Dock, the taskbar of KDE Plasma |
| 100 and more          | as it is        | `99+`               | as it is                                                    |
| A mark without number | `•`             | a red dot           | `1`                                                         |
| The bar               | one for the app | one for each window | one for the app                                             |

- There is one badge for the whole app. Whichever window sets it, the last one counts. With more than one window, add up the number in one place
- Each window has a bar of its own. macOS and Linux show that of the window that has called last. When it closes or sets `null`, they go back to that of another window
- On Linux, only an app that was installed with the [installer](installer.md) has them: the desktop finds the icon by the `.desktop` file that is installed. On a desktop that does not know them, such as plain GNOME, nothing happens
- The badge is gone when the app ends. In a browser, `setProgress()` does nothing

## A window to see through

In an app that was made with `--allow transparent`, what lies behind the window is seen wherever the page paints nothing. That suits a clock or a little figure that floats on the screen.

```sh
bunx @okeru/webview dist --id io.example.app --allow transparent
```

```css
html {
  background: rgb(20 20 30 / 60%);
}
```

- CSS says what is seen through, and how much. Without a background of `html` or `body`, all of it is
- It holds for all windows of the app. Give `html` a solid background in those that are not to be transparent
- A click on a transparent part does not reach the app behind it, and what is behind is not blurred
- The window is transparent while the page loads, too, so the `background_color` of the manifest is not used
- On Linux the desktop needs a compositor. GNOME and KDE Plasma have one. Without it, those parts are black
- On macOS it needs something of the web view that is not public. Leave it out of apps for the App Store
- In a browser nothing is transparent
