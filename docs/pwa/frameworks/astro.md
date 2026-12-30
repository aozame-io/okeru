# Astro

## Set up

[Install](../install.md) the package. Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public`, and add `okeru` to the scripts:

```json
{ "scripts": { "dev": "okeru clean && astro dev", "build": "astro build && okeru" } }
```

`okeru clean` clears the service worker that a build you tried on `localhost` left behind.

## Show what happens

An Astro component needs no framework in the browser. Put `<PwaNotice />` into your layout:

```astro
<!-- src/components/PwaNotice.astro -->
<button id="update" hidden>
  Show the new version
</button>
<script>
  import { startPwa } from '@okeru/pwa';

  const pwa = startPwa();
  const button = document.querySelector('#update');
  pwa.subscribe(({ ready }) => {
    button.hidden = !ready;
  });
  button.addEventListener('click', () => pwa.update());
</script>
```

## The page without a network

Astro writes `src/pages/offline.astro` to `offline/index.html`, which is not found by itself. Do one of these:

- Write `build: { format: 'file' }` in `astro.config.mjs`
- Name it: `okeru --offline offline/index.html`
- Put a finished `offline.html` into `public`

## With a server

Pages drawn on the server need the [link to the manifest](../name-and-icon.md#pages-your-server-draws) in their head. Name those that open again once they were seen: `okeru --visited '/articles/*'` ([Pages your server draws](../server-pages.md)). This has been tried with `@astrojs/node`.

The sample app [reader](https://github.com/aozame-io/okeru/tree/main/examples/reader) is made with Astro. It keeps only the pages that were read.
