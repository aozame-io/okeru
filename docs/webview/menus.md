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

A `role` is one of `undo`, `redo`, `cut`, `copy`, `paste`, `selectAll`, `minimize`, `fullscreen`, `close`, `quit` and `separator`, which is a line between entries.

macOS always has the menus to quit and to edit, also when you do not write them.
