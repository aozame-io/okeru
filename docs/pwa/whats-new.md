# What's new

What changed for `@okeru/pwa`, newest first. Both packages get the same version at the same time. For the window, see [What's new in @okeru/webview](../webview/whats-new.md). `npx okeru --version` says which one you have.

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
