# An install button

Show the button while `canInstall` is `true`, and call `install()` when it is pressed. That is all, in every browser:

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();
const button = document.querySelector<HTMLButtonElement>('#install')!;

pwa.subscribe(({ canInstall }) => {
  button.hidden = !canInstall;
});
button.addEventListener('click', () => {
  void pwa.install();
});
```

In React:

```tsx
import { startPwa } from '@okeru/pwa';
import { useSyncExternalStore } from 'react';

const pwa = startPwa();

export function InstallButton() {
  const canInstall = useSyncExternalStore(
    pwa.subscribe,
    () => pwa.get().canInstall,
    () => false,
  );
  return canInstall && <button onClick={() => void pwa.install()}>Install</button>;
}
```

What happens then depends on the browser. You do not have to tell them apart:

| Where the page is open                                | What `install()` does                                                            |
| ----------------------------------------------------- | -------------------------------------------------------------------------------- |
| Chrome, Edge and others made of Chromium              | the browser asks the person                                                      |
| Safari and others on an iPhone or iPad                | shows how to add the app to the home screen, for a page cannot do that by itself |
| Safari on a Mac                                       | shows how to add it to the Dock                                                  |
| inside another app, such as LINE, or a web view       | shows how to open the page in the real browser                                   |
| installed already, or a browser that installs nothing | nothing. `canInstall` is `false`                                                 |

The steps are in Japanese when the `lang` of `<html>` is `ja`, and in English for every other language. Without a `lang`, the language of the browser decides. You can [add other languages and write them in your own words](languages.md#the-steps-to-install-it).

`install()` gives `true` when the app was installed. After the steps it gives `false`, for Safari does not say whether the person did it.

To tell a “no” from steps that were shown, look at `way` before you call it:

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();

export async function install(): Promise<'installed' | 'refused' | 'steps'> {
  const { way } = pwa.get();
  if (await pwa.install()) return 'installed';
  return way === 'prompt' ? 'refused' : 'steps';
}
```

## Steps of your own

To show the steps in your own design, look at `way` and leave `install()` for `'prompt'`:

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();
const hint = document.querySelector<HTMLElement>('#install-hint')!;
const hints = {
  ios: 'Open the share menu and choose “Add to Home Screen”.',
  mac: 'Choose “Add to Dock” in the File menu.',
  browser: 'Open this page in Safari or Chrome to install it.',
};

pwa.subscribe(({ way }) => {
  hint.textContent = way === undefined || way === 'prompt' ? '' : hints[way];
});
```

| `way`       | Where the page is open                                |
| ----------- | ----------------------------------------------------- |
| `'prompt'`  | the browser can ask. Call `install()`                 |
| `'ios'`     | an iPhone or iPad                                     |
| `'mac'`     | Safari on a Mac                                       |
| `'browser'` | inside another app, or a web view                     |
| `undefined` | installed already, or a browser that installs nothing |

## Good to know

A person can be asked once for each press. After a “no”, `canInstall` is `false` until the browser offers it
again. Keep the button out of the way and not in front of everything.

LINE, Instagram and the like are told apart by the name they give themselves. Neither this nor the steps have been tried in
the real apps, or on a real iPhone.

The sample app [timer](https://github.com/aozame-io/okeru/blob/main/examples/timer/src/App.vue) has steps of its own, in Vue.
