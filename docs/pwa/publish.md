# Publish

okeru needs nothing of a host but to serve the files. A few points decide whether people can install the app and get new versions.

## What the host has to do

| What                                                | Why                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------- |
| HTTPS                                               | browsers run service workers nowhere else, except on `localhost`                |
| `Cache-Control: no-cache` for `sw.js`               | people would otherwise wait for a new version until the copy at a CDN runs out  |
| Upload the whole folder at once                     | `sw.js` names every file. If one is missing, the new version is not taken       |
| Give the files as they are                          | a host that rewrites pages or scripts gives something else than the build wrote |
| `index.html` for every address of a single-page app | with a network, an address such as `/settings` is asked of the host             |

The other files can have any `Cache-Control`.

## In a folder of a site

An app at `https://example.com/notes/` has to know its folder. Vite, Nuxt and SvelteKit tell okeru the one in their settings (`base` in Vite), and Next.js its `basePath`. For others, name it: `okeru --base /notes/`.

Several apps on one site each need a folder of their own. okeru keeps their files apart. Read what [`id`](name-and-icon.md#the-name-and-the-colours) means before you write one.

## GitHub Pages

This builds an app of Vite and publishes it with every push to `main`. In the settings of the repository, choose **Pages → Source → GitHub Actions** once.

```yaml
# .github/workflows/pages.yml
name: Pages
on:
  push:
    branches: [main]

jobs:
  pages:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: ${{ steps.pages.outputs.page_url }}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - run: npx vite build --base "/${{ github.event.repository.name }}/"
      - uses: actions/upload-pages-artifact@v5
        with:
          path: dist
      - id: pages
        uses: actions/deploy-pages@v5
```

GitHub Pages lets browsers keep every file for 10 minutes, and that cannot be changed. okeru asks past that copy when it looks for a new version. For an address that is not a file, GitHub Pages gives its `404.html`, so copy `index.html` to `404.html` if your app has such addresses.

## After publishing

Let okeru look at what the host makes of it. It fetches the page and every file, as a first visit does:

```sh
npx okeru doctor https://your-app
```

[okeru doctor](doctor.md) explains what it finds.
