# A title bar of your own

The page can have the place of the title bar, and put its tabs, a field to search or its menus at the very top of the window. It is said as on the web, with the [Window Controls Overlay](https://developer.mozilla.org/docs/Web/API/Window_Controls_Overlay_API), so the same page also works as an app that was installed from Chrome or Edge.

Add `display_override` to the manifest:

```json
{
  "name": "Notes",
  "display": "standalone",
  "display_override": ["window-controls-overlay"]
}
```

## Making the bar

The bar is an element like any other. CSS says where it lies, and by which parts the window is moved:

```css
.title-bar {
  position: fixed;
  top: 0;
  left: env(titlebar-area-x, var(--titlebar-area-x, 0px));
  width: env(titlebar-area-width, var(--titlebar-area-width, 100%));
  height: env(titlebar-area-height, var(--titlebar-area-height, 32px));
  app-region: drag;
  --app-region: drag;
}
.title-bar :is(button, input) {
  app-region: no-drag;
  --app-region: no-drag;
}
```

`env()` and `app-region` are the words of the web. The web views of macOS and Linux know neither, so okeru has variables with the same names. With both, as above, the bar works on all systems and in an installed web app.

- A part with `drag` moves the window, and two clicks on it fill the screen. On macOS they do what the person has chosen in the settings of the system
- Give buttons and fields `no-drag`. Without it, they may not get their clicks
- `titlebar-area-*` is the place without the buttons to close the window and the others. To have the colour of the bar behind those too, lay an element around it that is as wide as the page

## The buttons and the height

| System  | The buttons                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------- |
| macOS   | those of the system, at the left. They lie in the middle of the bar, however high it is                             |
| Windows | at the right, from okeru. Windows 11 shows the places to snap to when the mouse is on the one that fills the screen |
| Linux   | at the right, from okeru. Where the desktop puts the buttons of other windows is not looked at                      |

The bar is 32 pixels high at first. `setTitleBarHeight()` changes that, and moves the buttons and `titlebar-area-*` with it:

```ts
import { setTitleBarHeight } from '@okeru/webview/page';

await setTitleBarHeight(40);
```

With `0` there are no buttons either. Together with [a window to see through](window-and-icon.md#a-window-to-see-through), that makes a little thing without a frame. Give the page some way to close it.

On Windows and Linux the buttons have the colour of the text of `body`. CSS in the page can give them another:

```css
okeru-window-buttons {
  color: white;
}
```

For buttons of your own, there are [`setWindowState()`](window-and-icon.md#how-large-it-is-and-where) and `window.close()`.

## Asking for it

`navigator.windowControlsOverlay` is there on all systems. Its types for TypeScript come with an import of `@okeru/webview/page`:

```ts
const { windowControlsOverlay } = navigator;

windowControlsOverlay.visible;
windowControlsOverlay.getTitlebarAreaRect(); // x, y, width, height
windowControlsOverlay.addEventListener('geometrychange', () => {
  console.log(windowControlsOverlay.getTitlebarAreaRect());
});
```

While the window fills the whole screen, `visible` is `false` and there are no buttons. `--titlebar-area-height` stays as it is, so that the bar can stay, too.

## Good to know

- It holds for all windows of the app
- On Windows and Linux, the [menus](menus.md) are not shown in the window. Their keys work. Put the menus into the page
- `@media (display-mode: window-controls-overlay)` does not match in a window of okeru
- On macOS, a window that lies behind another one has to be clicked before it can be moved
- The window can be made larger by its edges on all systems. On Linux those are the outer 5 pixels of the page
