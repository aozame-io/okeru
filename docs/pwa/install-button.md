# An install button

Browsers differ, and `way` says what is possible here:

| `way`       | What to show                                                                                |
| ----------- | ------------------------------------------------------------------------------------------- |
| `'prompt'`  | a button that calls `install()`                                                             |
| `'ios'`     | how to add it to the home screen from the share menu                                        |
| `'mac'`     | how to add it to the Dock from the File menu                                                |
| `'browser'` | to open the page in the real browser: it is inside another app, such as LINE, or a web view |
| `undefined` | nothing. It is installed already, or this browser cannot                                    |

```ts
import { startPwa } from '@okeru/pwa';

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
import { startPwa } from '@okeru/pwa';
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
