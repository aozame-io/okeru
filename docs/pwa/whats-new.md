# What's new

What changed for `@okeru/pwa`, newest first. All packages get the same version at the same time. For the others, see what's new in [@okeru/webview](../webview/whats-new.md) and [@okeru/mobile](../mobile/whats-new.md). `bunx okeru --version` says which one you have.

## 0.2.0-alpha.7

Not released yet

**Added:**

- [React Router](frameworks/react-router.md) as a framework and [TanStack Start](frameworks/tanstack.md) work with the plugin of Vite, as files and on a server. Until now, the build ended without a `sw.js`, or was finished before the pages were written

## 0.2.0-alpha.6

31 December 2026

**Added:**

- What okeru says in the page can be [in your own words and in other languages](languages.md): the steps that `install()` shows, as `startPwa({ texts })`
- The name of the app and its shortcuts can be in many languages, as `name_localized` in the manifest

**Changed:**

- On the first visit, the service worker no longer downloads again what the page has just loaded. It takes those files from the browser's own cache, once their content is checked. Until now, a first visit sent most files twice
- A command, an option or a value that is written wrong is answered with the nearest right one, such as `Did you mean --keep?`
- When `startPwa()` is called again with other options, the console says that they are not used. Only those of the first call count, as before
- On the first visit, the service worker no longer downloads again what the page has just loaded. It takes those files from the browser's own cache, once their content is checked. Until now, a first visit sent most files twice

**Fixed:**

- A request that you dropped from the [outbox](sending.md) while the server was refusing it could come back, in rare cases

## 0.2.0-alpha.5

30 December 2026

**Added:**

- In a build that has MSW in it, what okeru's service worker does now works too: opening offline, updates and notifications ([Without your server, with MSW](testing.md#without-your-server-with-msw)). okeru and MSW share one service worker, and there is nothing to set. Mocked responses never stay in the caches of okeru
- A build that has MSW in it now says so, and [okeru doctor](doctor.md) calls MSW in a published app a mistake

## 0.2.0-alpha.4

30 December 2026

**Fixed:**

- While you develop on Windows, the build after you save [your Rust for the page](rust.md) no longer stops now and then with `EPERM`

## 0.2.0-alpha.3

30 December 2026

**Added:**

- [MSW](testing.md#without-your-server-with-msw) (Mock Service Worker) works together with okeru, with nothing to set. While MSW answers a page, okeru does not start its own service worker there. Before, it took the place of the one of MSW, whose answers then stopped without an error
- `mockServiceWorker.js` is not kept on people's devices any more when it is in your build

## 0.2.0-alpha.2

30 December 2026

**Added:**

- [Rust for the page](rust.md): name the folder of a crate in the option `wasm`, and the page imports its functions, with their types, from `@okeru/wasm/<name of the folder>`. It is built to WebAssembly with the app, and again as you save. The values that go into Rust are checked as the app runs, too
- [`createTask()`](api/page.md) keeps the last result of a function, whether it still runs and its error, for React, Vue, Svelte and others

**Fixed:**

- Where a script or a comment in a page had the text `</head>` in it, the tags that okeru adds went in there: the script broke, or the tags did nothing
- A request that was dropped with [`outbox().drop()`](sending.md#show-what-waits) while it was being sent came back to the list when the server refused it

## 0.2.0-alpha.1

30 December 2026

There is nothing you have to change, unless your app has both `icon.svg` and `icon.png` (see Changed). Most of this version is about [`@okeru/webview`](../webview/whats-new.md).

**Added:**

- The options can also be in [`okeru.config.toml`](api/config.md). With the place of the schema on its first line, the editor offers the options, explains them and marks mistakes while you write
- [An install button](install-button.md) that works the same in every browser: show it while `canInstall` is true, and call `install()`. In Safari and in browsers inside other apps, `install()` now shows the steps. Before, it did nothing there. If you show steps of your own by `way`, nothing changes
- [`within`](updates.md#set-a-limit) of `startPwa()`: an open page is reloaded into a new version at the latest so many minutes after it found it. `until` says when. Nothing changes without it
- The guide shows how to [decide with code of your own](updates.md#decide-with-code-of-your-own) when a page updates, such as with an API of your server
- [Notifications from your server](notifications.md) in a few lines: `createPush()` of `@okeru/pwa/push` keeps the devices and sends, and `okeru push-key` makes the key. In the page, `startPush()` signs a device up, `renewPush()` keeps it signed up and `stopPush()` takes it out. `startPush(key)` stays as it was. With the plugin of Vite, `okeru push "Hello"` sends one while you develop, without a server of your own
- [`notify()`](notifications.md#from-the-page) shows a notification from the page, with a picture and buttons. `closeNotice(tag)` takes it back
- `startPush()` and `renewPush()` take `headers`, for servers that know people by a token. `createPush()` takes a `queue`: the place where [notifications for windows](notifications.md#where-notifications-wait-for-a-window) of `@okeru/webview` wait, such as your database. Without it, that is the memory of the server
- [The icon](name-and-icon.md#the-icon) can be made of an SVG, WebP, AVIF, JPEG or GIF too, not only of a PNG, with nothing more to install. Put it into `public` as `icon`, such as `public/icon.svg`. With more than one, the SVG is taken, or else the largest, and the build says which. The package is about 1.1 MB larger for it when installed. What browsers load is not

**Changed:**

- An app that has both `icon.svg` and `icon.png` now has its icon made of the SVG. To keep the PNG, name it in the option `icon`
- `okeru clean` without a folder leaves its worker in place for whoever has allowed notifications, so that they can be tried while developing. With a folder, it is as before

**Fixed:**

- When answers of the same address come shortly after one another, `keep` keeps the newest. Before, an older one could take its place, and was then shown offline

**Not tried yet:** notifications of the browser on a real iPhone, iPad, Mac or Android phone, and what happens when a person presses one. Sent through a real push service, they were seen in Chrome and Edge on Linux.

## 0.1.1

30 December 2026

Nothing changed in `@okeru/pwa`. This version is about [`@okeru/webview`](../webview/whats-new.md#011).

## 0.1.0

30 December 2026

The first full release. Coming from 0.1.0-alpha.9, there is nothing you have to change. If you come from an older one, look at what changed since, above all in [0.1.0-alpha.8](#010-alpha8).

`bun add -d @okeru/pwa` gives you this version. Names may still change before 1.0.0, but only in a version such as 0.2.0, which is not taken by itself when `package.json` says `^0.1.0`.

**Added:**

- The options can be in [`okeru.config.ts`](api/config.md), one file for `@okeru/pwa` and `@okeru/webview`. Nothing changes without it
- `okeru()` of `@okeru/pwa/hono`, a middleware that makes [a hono server](frameworks/hono.md#on-a-server) installable and usable offline with one line. If you wrote the link to the manifest by hand, take it out: pages that have one are left as they are

**Changed:**

- The picture for the icons now goes into `public`: `public/icon.png`, or `static/icon.png` in SvelteKit. Devices do not download it unless the app itself uses it. One beside `package.json` still works, with the same icons, and the build says where to move it ([the icon](name-and-icon.md#the-icon))

**Fixed:**

- A development server of Vite that ends or starts again no longer finishes the folder of the last build
- With `--also`, `okeru` still finds `_next/static` of a Next.js server by itself

**Not tried yet:**

- A real iPhone, iPad or Android phone. The service worker is tried in Chromium, WebKit (the engine of Safari) and Firefox, on computers. So [keeping the screen on](keep-awake.md), [filling it](always-open.md) and [the screens while an app starts](name-and-icon.md) have not been seen on a device
- [Notifications](notifications.md) through the servers of Google, Apple and Mozilla
- [The share menu](sharing.md) of a real Android phone
- [Sending](sending.md) after the app was closed
- Vercel

Try what you use of these on real devices before you count on it.

## 0.1.0-alpha.9

29 December 2026

**Fixed:**

- `keepAwake()` asks again [half a second after a press](keep-awake.md#know-whether-it-worked). Before, a button that turns it on and off saw `'on'` too early, and turned it off

## 0.1.0-alpha.8

29 December 2026

**Added:**

- `every()` takes [`first`](always-open.md), the time until it is done for the first time, for when what was kept is still new
- `retry` of `every()` can be [a function](always-open.md) that gets how many tries failed in a row

**Changed:**

- An option that is wrong stops the build, and the message says which one and why. Before, some of them did nothing. A name that okeru does not know, such as a typing mistake, is only pointed out
- What is wrong in the manifest is left out, and the message says so. A `display` that does not exist stopped the build before, and is `standalone` now. `okeru doctor` finds such mistakes in a published manifest too
- A push whose `title` is not text, or whose `navigate` cannot be opened, is not shown, and the console says why. Before, browsers other than Safari showed it. If notifications stop coming, look at [what your server sends](notifications.md)
- `keepAwake()` asks again [when somebody touches the page or presses a key](keep-awake.md#know-whether-it-worked). Safari allows it for the first time only then

**Fixed:**

- `keep` with `days: Infinity` took every copy for an old one. It is refused now: 36,500 days is the most
- One entry that cannot be read no longer empties the whole [outbox](sending.md). The others are listed and sent
- A button of a push without an `action` or a `title` is left out. Before, the whole notification was missing

## 0.1.0-alpha.7

29 December 2026

**Added:**

- [`pages`](offline.md#choose-the-page-by-address) opens a page of the build at addresses such as `/boards/7`, without asking the server
- `offline` can be [written per address](offline.md#choose-the-page-by-address) too
- [`ignore`](offline.md#leave-addresses-alone) names addresses that the service worker leaves alone
- [`startPwa({ reload })`](updates.md#a-screen-nobody-reloads) reloads a screen that nobody touches, once your function says that it may
- For [apps that stay open](always-open.md): `every()` does something again and again, also after the device slept, and `toggleFullscreen()` fills the screen
- `openedAsApp()` says whether the page was opened from its icon. `storageState()` and `askPersist()` are about [the room on the device](always-open.md#room-on-the-device)
- `keepAwake({ onChange })` tells [whether the screen stays on](keep-awake.md#know-whether-it-worked)

**Fixed:**

- `okeru doctor` failed for apps whose build runs outside the scripts of `package.json`, such as with mise, although nothing was wrong. It is a warning now
- `okeru doctor` takes the full path of a folder too
- `ready` becomes `true` for a new version also on pages that `addToWorker` answered
- `installed` stays `true` when an app that fills the screen is reloaded
- In Firefox, an app drawn by a server, such as Next.js, showed the browser's error without a network. It shows the `offline` page now

## 0.1.0-alpha.6

27 December 2026

**Added:**

- [`okeru doctor`](doctor.md) looks for mistakes in the project and at the published address, and says what to do about them

## 0.1.0-alpha.4 and 0.1.0-alpha.5

27 December 2026

Nothing changed in `@okeru/pwa`. These versions are about `@okeru/webview`.

## 0.1.0-alpha.3

27 December 2026

**Changed:**

- The package is called `@okeru/pwa`. It was `@okeru/okeru`. Change the name in `package.json` and in your imports. The command is still called `okeru`, and people who have your app notice nothing

## 0.1.0-alpha.2

26 December 2026

**Changed:**

- Apps that use none of `keep`, `visited`, `resend` and `onReceived()` get a smaller service worker (4.9 KB instead of 7.3 KB, compressed)
- The screens for iPhones (`splash`) are made faster

**Fixed:**

- Files with names such as `logo@2x.png` are there without a network too

## 0.1.0-alpha.1

25 December 2026

The first version on npm.
