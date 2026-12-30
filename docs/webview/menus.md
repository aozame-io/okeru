# Menus

The menus at the top of the window, or on macOS at the top of the screen. The web has no function for them, so it is in `@okeru/webview/page`. In a browser it does nothing, and one build is enough for both.

```ts
import { setMenu } from '@okeru/webview/page';

let isDark = false;

export async function showMenu(): Promise<void> {
  await setMenu([
    {
      label: 'File',
      items: [
        { label: 'Reload', key: 'CmdOrCtrl+R', onClick: () => location.reload() },
        { role: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'View',
      items: [
        {
          label: 'Dark',
          checked: isDark,
          onClick: () => {
            isDark = !isDark;
            void showMenu();
          },
        },
      ],
    },
  ]);
}
```

Call it when the page starts. Calling `setMenu()` again takes the place of what was there, which is how an entry gets or loses its mark.

## An entry

| Field      | What it is                                                                  |
| ---------- | --------------------------------------------------------------------------- |
| `label`    | what it says                                                                |
| `key`      | such as `CmdOrCtrl+N`: Command on macOS, Ctrl elsewhere                     |
| `onClick`  | what happens                                                                |
| `checked`  | `true` shows a mark, `false` leaves a place for one                         |
| `disabled` | it is grey, and cannot be chosen                                            |
| `items`    | the entries of a menu in the menu                                           |
| `role`     | the system does it itself. Its words are English, unless you give a `label` |

A `role` is one of `undo`, `redo`, `cut`, `copy`, `paste`, `selectAll`, `find`, `minimize`, `fullscreen`, `close`, `quit` and `separator`, which is a line between entries. `find` opens the bar to [find words in the page](in-the-window.md#find-in-the-page).

macOS always has the menus to quit and to edit, also when you do not write them.

## The right-click menu

`showContextMenu()` opens a menu where the person has clicked. It looks like the other menus of the system, and its entries are written as above.

```ts
import { showContextMenu } from '@okeru/webview/page';

document.addEventListener('contextmenu', (event) => {
  void showContextMenu(event, [
    { label: 'Reload', onClick: () => location.reload() },
    { role: 'separator' },
    { role: 'copy', label: 'Copy' },
  ]);
});
```

In the window it takes the place of the menu of the web view. In a browser it does nothing, and the menu of the browser opens as always.

- **Only on some things**: listen on an element of the page, such as a row of a list, instead of the whole `document`
- **From a button**: call it with the event of a `click`
- **After it has closed**: the promise is done then, whether something was chosen or not
- **`key`** is only shown in this menu. For the key itself, put the same entry into `setMenu()`
