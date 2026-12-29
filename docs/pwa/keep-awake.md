# Keeping the screen on

For a timer, a recipe, a score:

```ts
import { keepAwake } from '@okeru/pwa';

const stop = keepAwake();
setTimeout(stop, 10 * 60_000);
```

The browser lets go of the screen whenever the page is hidden. `keepAwake()` asks again when it is back, until
you call what it returned.

## Know whether it worked

With a low battery the browser may refuse, and old browsers cannot do it. `onChange` tells you, so that you can say so on the page:

```ts
import { keepAwake } from '@okeru/pwa';

keepAwake({
  onChange: (state) => {
    if (state === 'refused') console.log('The screen may go off. Is the battery low?');
  },
});
```

| `state`         | What it means                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| `'on'`          | the screen stays on                                                                                                 |
| `'off'`         | the browser let go, mostly because the page is hidden. It is asked again when the page is back                      |
| `'refused'`     | the browser did not allow it. It is asked again when the page is back, or when somebody touches it or presses a key |
| `'unsupported'` | this browser cannot do it                                                                                           |

Safari allows it for the first time only when somebody touches the page. When `keepAwake()` is called as the page opens, the state is `'refused'` there until the first touch. You need no button for that.

It asks half a second after the press. So a button of yours that turns this on and off sees the state from before it was pressed.
