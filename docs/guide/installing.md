# Installing

## An install button

Browsers differ, and `way` says what is possible here:

| `way`       | What to show                                                                                |
| ----------- | ------------------------------------------------------------------------------------------- |
| `'prompt'`  | a button that calls `install()`                                                             |
| `'ios'`     | how to add it to the home screen from the share menu                                        |
| `'mac'`     | how to add it to the Dock from the File menu                                                |
| `'browser'` | to open the page in the real browser: it is inside another app, such as LINE, or a web view |
| `undefined` | nothing. It is installed already, or this browser cannot                                    |

```ts
import { startPwa } from '@okeru/okeru';

const pwa = startPwa();
const button = document.querySelector<HTMLButtonElement>('#install')!;
const hint = document.querySelector<HTMLElement>('#install-hint')!;
const hints = {
  ios: 'Open the share menu and choose “Add to Home Screen”.',
  mac: 'Choose “Add to Dock” in the File menu.',
  browser: 'Open this page in Safari or Chrome to install it.',
};

pwa.subscribe(({ way }) => {
  button.hidden = way !== 'prompt';
  hint.textContent = way === undefined || way === 'prompt' ? '' : hints[way];
});
button.addEventListener('click', () => {
  void pwa.install();
});
```

In React:

```tsx
import { startPwa } from '@okeru/okeru';
import { useSyncExternalStore } from 'react';

const pwa = startPwa();

export function InstallButton() {
  const way = useSyncExternalStore(
    pwa.subscribe,
    () => pwa.get().way,
    () => undefined,
  );
  if (way === 'ios') return <p>Open the share menu and choose “Add to Home Screen”.</p>;
  return way === 'prompt' ? <button onClick={() => void pwa.install()}>Install</button> : null;
}
```

A person can be asked once for each press. After a “no”, `way` is `undefined` until the browser offers it
again, so keep the button out of the way and not in front of everything.

LINE, Instagram and the like are told apart by the name they give themselves. This has not been tried in
the real apps.

The sample app [timer](https://github.com/aozame-io/okeru/blob/main/examples/timer/src/App.vue) does this in Vue.

## The name and the colours

Put a `manifest.webmanifest` in the folder of files that are served as they are (`public`, or `static` in
SvelteKit). okeru fills in what you leave out:

```json
{
  "name": "Tea Timer",
  "short_name": "Tea",
  "theme_color": "#00aa77",
  "background_color": "#ffffff"
}
```

With Vite, Nuxt and SvelteKit on a server, the options can say the same: `okeru({ manifest: { name: 'Tea Timer' } })`.

> [!IMPORTANT]
> A browser knows an app by its `id`, or by its `start_url` where there is no `id`. Never change it after you
> published: the browser takes the app for another one. If you write an `id`, write the folder the app is
> served at, such as `/` or `/notes/`. It is counted from the start of the site, so two apps in folders of one
> site that both say `/` are the same app to the browser.

## The icon

From one square picture (`icon.png` beside `package.json`, 1024x1024) come the icons for Android and
desktops, a maskable one with the drawing inside the part that is never cut away, `apple-touch-icon.png` and
`favicon.ico`.

- Name another picture with `okeru({ icon: 'art/logo.png' })` or `--icon art/logo.png`
- `background_color` is put behind a picture with clear parts, where a phone wants a full square
- `icon.svg`, JPEG and WebP work where [sharp](https://sharp.pixelplumbing.com) is installed
- Icons and files you made yourself stay as they are, and only what is missing is added
- An icon gets a new name when the picture changes, which is what makes Chrome offer the new one to people
  who have installed the app

`splash: true` (`--splash`) makes the screens iPhones and iPads show while the app opens, and
`splash: { dark: '#000' }` a second set for dark mode. The links add about 6 KB to every page for a set. They
have not been looked at on a real iPhone.

## Mistakes the build finds

The build stops when a mistake keeps the app from being installed, such as an icon that is missing or has
another size than the manifest says. It warns about what a browser would silently leave out: screenshots,
shortcuts, `share_target`, `file_handlers` and `protocol_handlers`.

## Pages your server draws

Pages in the folder get their tags on their own, and so do all pages of Nuxt. Where another server draws the
pages, write this in their head. The other icons are found by their names:

```html
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
```

SvelteKit stops at a link to a file that is not there yet, so there the `manifest.webmanifest` in `static` is
needed, if only with the name.
