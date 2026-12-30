# Frameworks

okeru works on the files that a build wrote, so it does not depend on a framework. What differs is where you add it.

| Framework                                    | Where okeru goes                    | Tried with                               |
| -------------------------------------------- | ----------------------------------- | ---------------------------------------- |
| [React](react.md)                            | plugin of Vite                      | Vite                                     |
| [React Router](react-router.md)              | plugin of Vite                      | in the browser only, files, and a server |
| [TanStack Router](tanstack.md)               | plugin of Vite                      | Vite                                     |
| [TanStack Start](tanstack.md#tanstack-start) | plugin of Vite                      | files, a server, and Nitro               |
| [Preact](preact.md)                          | plugin of Vite                      | Vite                                     |
| [Vue](vue.md)                                | plugin of Vite                      | Vite                                     |
| [Svelte](svelte.md)                          | plugin of Vite                      | Vite                                     |
| [hono](hono.md)                              | the command, and a line on a server | `hono/jsx` in the browser, and a server  |
| [Next.js](nextjs.md)                         | the command, after the build        | `output: 'export'`, and a server         |
| [Astro](astro.md)                            | the command, after the build        | files, and a server                      |
| [SvelteKit](sveltekit.md)                    | the command, or around the adapter  | files, and a server                      |
| [Nuxt](nuxt.md)                              | a module                            | `nuxi generate`, and a server            |

Each row is a real app that is built and opened without a network, in Chromium, on every change.

## Anything else

Any build that writes a folder with an `index.html` can be finished with the command. Run it after the build, and name the folder if it is not found: `okeru my-folder`. This has been tried only with the frameworks above.

If you use Vite with a framework that is not listed, add the plugin as in [React](react.md).

## Where a server draws the pages

Make an `offline.html` that is shown [without a network](../offline.md), and put the manifest into [the head of the pages](../name-and-icon.md#pages-your-server-draws). To open pages again that were seen, name them in [`visited`](../server-pages.md).

## Not working yet

- **SvelteKit and Nuxt servers that were built already.** These have the sizes of the files in them, so the command refuses. Use the ways in [SvelteKit](sveltekit.md) and [Nuxt](nuxt.md)
- **TanStack Start and React Router on Cloudflare, Netlify and others that bring their own plugin** have not been tried
- **Vercel** has not been tried
