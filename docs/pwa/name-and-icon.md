# Name, colours and icon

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

The name can be [in many languages](languages.md#the-name).

> [!IMPORTANT]
> A browser knows an app by its `id`, or by its `start_url` where there is no `id`. Never change it after you
> published: the browser takes the app for another one. If you write an `id`, write the folder the app is
> served at, such as `/` or `/notes/`. It is counted from the start of the site, so two apps in folders of one
> site that both say `/` are the same app to the browser.

## The icon

From one picture in `public` (`static` in SvelteKit) come the icons for Android and
desktops, a maskable one with the drawing inside the part that is never cut away, `apple-touch-icon.png` and
`favicon.ico`.

Name the picture `icon`. These kinds work, with nothing else to install:

| File                                                                                   | What it has to be                                       |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `icon.svg`                                                                             | of any size. One that is not square gets room around it |
| `icon.png`, `icon.webp`, `icon.avif`, `icon.gif` or `icon.jpg` (`icon.jpeg` works too) | square, and 512x512 or more. 1024x1024 is best          |

- Where there are several, the finest one is taken: the SVG, or else the largest picture. The build says which
- Each icon is made straight from that picture, and an SVG is drawn anew in every size
- An SVG with text in it (`<text>`) cannot be taken, since the text looks different on every computer. Turn the text into
  paths in your drawing program
- HEIC, TIFF and JPEG for print (CMYK) do not work. Save the picture as one of the kinds above
- Name another picture with `okeru({ icon: 'art/logo.png' })` or `--icon art/logo.png`. The plugins count the
  path from the folder of the app, and the command from the folder you run it in
- In a monorepo, it is the `public` of the app, such as `apps/web/public`, not one of the whole repository
- The picture is uploaded with the other files in `public`, but devices do not download it unless the app
  itself uses it
- Up to 0.1.0-alpha.9 its place was beside `package.json`. That still works, and the build tells you to move it
- `background_color` is put behind a picture with clear parts, where a phone wants a full square
- Where [sharp](https://sharp.pixelplumbing.com) is installed, it reads what okeru cannot, such as an SVG with text, or
  TIFF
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
