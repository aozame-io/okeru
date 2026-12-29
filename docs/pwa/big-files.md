# Big files the app needs

An app made of a big wasm, such as a drawing or video editor, names it in `needs`:

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru({ needs: ['/*.wasm'] })] };
```

A new version now waits for these files like for all the others, however big they are. `*` stands for anything, and
`/` is the folder of the app, so `/*.wasm` is every wasm in it. The build stops when no file fits.

Without `needs`, a file of more than 5 MB is there offline only after a page has used it. That is not enough for
a file the app cannot start without:

- **After an update**, the new wasm is another file. Someone who goes offline before using it once has the new
  app without its wasm
- What a **web worker** loads on the very first visit is not noticed, and is kept from the second visit on

Leave out what only some people use, such as a converter behind a button. Everyone would download it, and again
with every version that changes it.

A video that is only played is not kept, because the browser asks for it in parts. `fetch('/movie.mp4')` in the
page keeps it ahead of time.
