# Command line

```text
okeru [folder] [options]
okeru clean [folder]
okeru doctor [folder or address]
okeru wasm
okeru push-key
okeru push <title> [--open <page>]
```

Run it as `bunx okeru` (`npx okeru` with npm), or by its name in the scripts of `package.json`. `bunx okeru` needs `@okeru/pwa` in the project.

| Command                            | What it does                                                                                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `okeru [folder]`                   | finishes a build. Without a folder, it finds the one that was built                                                                                                                                                            |
| `okeru clean [folder]`             | for development: writes a `sw.js` into `static` or `public` that clears an old build and lets [notifications](../notifications.md) be tried. With a folder, such as `dist`, one that removes okeru from the browsers of people |
| `okeru doctor [folder or address]` | looks for mistakes and says what to do about them. It changes nothing ([okeru doctor](../doctor.md))                                                                                                                           |
| `okeru wasm`                       | builds your [Rust for the page](../rust.md), and writes the modules that it imports. The plugin of Vite does it by itself                                                                                                      |
| `okeru push-key`                   | makes the key a server needs to [send notifications](../notifications.md), and writes it into `.env.local`                                                                                                                     |
| `okeru push <title>`               | sends a notification to the browsers that asked for them [in the development server of Vite](../notifications.md#from-the-server-try-it-with-vite). `--open <page>` is the page a press opens                                  |

## Options

| Option                       | What it does                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `--offline <page>`           | the page for [addresses that are not kept](../offline.md)                                                                            |
| `--pages <address=page>`     | the page that is shown [at addresses that are not files](../offline.md#choose-the-page-by-address), such as `'/boards/*=index.html'` |
| `--ignore <address>`         | what the service worker [leaves alone](../offline.md#leave-addresses-alone), such as `'/api/*'`                                      |
| `--needs <files>`            | [big files](../big-files.md) that are kept from the first visit on, such as `'/*.wasm'`                                              |
| `--icon <picture>`           | the picture [every icon](../name-and-icon.md#the-icon) is made of (`public/icon.png`)                                                |
| `--splash`                   | makes the screens that iPhones and iPads show while the app opens                                                                    |
| `--base <address>`           | the address the folder is served at (`/`)                                                                                            |
| `--worker <file>`            | the name of the service worker (`sw.js`)                                                                                             |
| `--also <address=folder>`    | another folder that is served too                                                                                                    |
| `--visited <page>`           | [pages of a server](../server-pages.md) that open again once they were seen                                                          |
| `--visited-signed-in <page>` | the same for pages [for one person](../signing-in.md)                                                                                |
| `--keep <address=how>`       | [answers](../api-answers.md) that are kept, such as `'/api/*=network-first'`                                                         |
| `--resend <address>`         | where to what is sent [waits for a network](../sending.md)                                                                           |
| `--add-to-worker <file>`     | [a script of yours](../worker-code.md) in the service worker                                                                         |
| `--help`, `--version`        | shows all of this, or the version                                                                                                    |

`--offline`, `--pages`, `--ignore`, `--needs`, `--also`, `--visited`, `--visited-signed-in`, `--keep` and `--resend` can be given more than once. `okeru doctor` takes only `--also` and `--worker`.

Options that every build needs can be in [okeru.config.ts or okeru.config.toml](config.md) instead. What is said here goes before it.

Put quotes around what has a `*` in it, or the shell replaces it with names of files.

## Which folder it finds

What Next.js built, or else one of `dist/client`, `build/client`, `.output/public`, `dist`, `build` and `out`. The last three count only with an `index.html` in them. If there is more than one, okeru stops and asks you to name it.

## How it ends

The exit code is 0 when all went well, and 1 for a mistake. A warning does not change it.
