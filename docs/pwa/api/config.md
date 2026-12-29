# okeru.config.ts

What you say about your app can be in one file, in the folder of the app, beside its `package.json`. You do not need it: without the file, all works as before.

<SettingsFilm />

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  pwa: {
    keep: { '/api/*': { how: 'network-first', days: 7 } },
  },
  webview: {
    page: 'dist',
    id: 'io.example.app',
  },
});
```

`pwa` takes the [options of the build](options.md). `webview` is for [`@okeru/webview`](../../webview/api/config.md): leave it out if you do not use that package. The editor knows both parts, whichever of the two packages you installed.

## Who reads it

| What                                      | Where it looks for the file       |
| ----------------------------------------- | --------------------------------- |
| the command `okeru`, also `okeru doctor`  | the folder that it runs in        |
| the plugin of Vite                        | the folder of `vite.config.ts`    |
| the module of Nuxt                        | the folder of the app             |
| `okeru()` around the adapter of SvelteKit | the folder that the build runs in |

If you gave `root`, the folder of the app, to the plugin, to the module or after the adapter, that folder is taken instead. `finish()` does not read the file: it does what your script tells it.

No other folder is looked at. In a monorepo, put a file into the folder of each app, and run the command there.

## What goes first

An option that is said to the command or to the plugin replaces the one of the same name in the file. The two are not merged: with `--keep` on the command line, nothing of `keep` in the file is left.

The paths in the file are counted from the folder that it is in, and `icon` from `root` where you say one.

## What the file can be called

`okeru.config.ts`, `okeru.config.mts`, `okeru.config.js` or `okeru.config.mjs`. Only one of them may be there.

Node reads the first two from 22.18 on, and Bun always. With an older Node, take `okeru.config.mjs`. Node does not look at the types and only takes them out, so an `enum` does not work.

## When something is wrong

The build stops, and the message says where the mistake is:

```text
okeru: okeru.config.ts, in `pwa`: `keep['/api/*'].days`: it has to be a number, and is a string
```

A name that does not exist is only pointed out. A mistake in `webview` does not stop `okeru`, and one in `pwa` does not stop `okeru-webview`.
