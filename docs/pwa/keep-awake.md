# Keeping the screen on

For a timer, a recipe, a score:

```ts
import { keepAwake } from '@okeru/pwa';

const stop = keepAwake();
setTimeout(stop, 10 * 60_000);
```

The browser lets go of the screen whenever the page is hidden. `keepAwake()` asks again when it is back, until
you call what it returned. With a low battery the browser may refuse, and nothing happens.
