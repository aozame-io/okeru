---
layout: home
title: Make a web app installable and usable offline
hero:
  name: '@okeru/pwa'
  text: Installable, and there without a network
  tagline: Add it to your build, whatever the app is built with. You write no service worker, and it works before you set any option.
  actions:
    - theme: brand
      text: Get started
      link: /pwa/introduction
    - theme: alt
      text: Your first app
      link: /pwa/first-app
    - theme: alt
      text: Open the sample apps
      link: /demo/
      target: _self
features:
  - title: Opens without a network
    details: The files of your build stay on the device. Answers of an API and pages of a server stay only when you choose them.
    link: /pwa/offline
  - title: Updates that lose no input
    details: An open page keeps the version it was opened with. It is not reloaded behind the back of someone who is typing.
    link: /pwa/updates
  - title: A button to install
    details: One call asks the browser to install the app, or shows the steps where a browser cannot ask. The icons are made from one picture.
    link: /pwa/install-button
  - title: Any framework
    details: React, Preact, Vue and Svelte with Vite, React Router, TanStack, hono, Next.js, Astro, SvelteKit and Nuxt, each tried with a real app on every change.
    link: /pwa/frameworks/
  - title: Add what you need
    details: Sending later, notifications, and what other apps share. Each is a few lines, and only for the apps that want it.
    link: /pwa/sending
  - title: Finds mistakes for you
    details: The command okeru doctor looks at your build and at the published site, and tells you how to repair what it finds.
    link: /pwa/doctor
---

## Add it to an app made with Vite

```sh
bun add -d @okeru/pwa@alpha
```

Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public`, and add the plugin:

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

Build, and the app can be installed and opens without a network. [Install](install.md) goes on from here, and [Frameworks](frameworks/index.md) has the others.
