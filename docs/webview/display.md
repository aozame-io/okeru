# Screens, text size and fonts

Most of what the person has set up for the computer reaches the page by the web itself. Only for the other screens there is a function.

## Screens

```ts
import { screens } from '@okeru/webview/page';

const all = await screens();
const other = all.find((screen) => !screen.isCurrent);
if (other !== undefined) console.log(other.width * other.scale, other.height * other.scale);
```

| Name              | What it is                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| `width`, `height` | the size, as the page counts it. Multiplied by `scale`, it is the number of pixels                    |
| `x`, `y`          | where it is, from the top left of the main screen on. A screen at the left of the main one is below 0 |
| `scale`           | how many pixels one of the page takes, such as 2 on a Mac with Retina                                 |
| `isPrimary`       | whether it is the main screen                                                                         |
| `isCurrent`       | whether the window is on it                                                                           |

No `--allow` is needed. In a browser it gives an empty list. For the screen with the window alone, `screen.width`, `screen.height` and `devicePixelRatio` of the web are enough.

## Dark mode

Use `prefers-color-scheme`. It changes while the app is open, too:

```css
:root {
  color-scheme: light dark;
}
body {
  background: light-dark(#fff, #1b1b1f);
  color: light-dark(#1b1b1f, #fff);
}
```

## Text size

Do not enlarge anything by yourself: the window already does so.

| System  | What the person sets up                                    | In the window                                                                   |
| ------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Windows | Settings → Accessibility → Text size                       | the whole page is larger. A change may show only after the app was opened again |
| Linux   | the size of the text in the settings of GNOME, for example | the whole page is larger, at once                                               |
| macOS   | nothing that holds for all apps                            | the person makes the display larger, or enlarges the page in your app           |

So that nothing is cut off, give widths in `rem` or `ch`, let lines wrap, and try your app at 200%.

## Fonts

`system-ui` is the font that the system uses for its menus and buttons. `font: menu` also takes over the size:

```css
body {
  font-family: system-ui, sans-serif;
}
.toolbar {
  font: menu;
}
```

| System  | `system-ui`                                                  | `font: menu`      |
| ------- | ------------------------------------------------------------ | ----------------- |
| macOS   | San Francisco                                                | the same, 13px    |
| Windows | Segoe UI, or the one of the language                         | the same, 12px    |
| Linux   | the one that the person chose in the settings of the desktop | with its size too |

For code, use `font-family: ui-monospace, monospace`. There is no list of all fonts that are installed, because somebody could be told apart by it. Let the person type the name of the font, as in many editors, and put it before the others.
