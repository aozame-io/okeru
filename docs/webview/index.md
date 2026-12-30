---
layout: home
title: Make a web app a desktop app
hero:
  name: '@okeru/webview'
  text: Your web app in a window of its own
  tagline: Make an app for macOS, Windows and Linux from the web app that you have built. No browser is packed with it, and you need no Rust.
  actions:
    - theme: brand
      text: Get started
      link: /webview/introduction
    - theme: alt
      text: Your first app
      link: /webview/first-app
features:
  - title: Small
    details: The window is about 3 MB. The pages are shown by the web view that the system already has.
    link: /webview/introduction
  - title: The names you know
    details: The page opens and saves files, and shows notifications, under the same names as in Chrome and Edge.
    link: /webview/in-the-window
  - title: What a browser does not have
    details: Menus, the tray, keys that work everywhere, and opening at login.
    link: /webview/menus
  - title: Only what you allow
    details: The app names what it wants to use, such as the camera or a folder. Everything else is refused.
    link: /webview/permissions
  - title: An installer
    details: One command makes a .dmg, a -setup.exe or a .deb. --sign signs it and has Apple notarize it, and there are steps to make all three in GitHub Actions.
    link: /webview/installer
  - title: Updates
    details: The app gets its new versions by itself, and takes only those that you signed. It works as in @okeru/pwa.
    link: /webview/updates
  - title: Tests in the real window
    details: Click, type and read in the window from a test, on all three systems.
    link: /webview/testing
---

## Open what you have built

```sh
bun add -d @okeru/webview@alpha
bun run build
bunx @okeru/webview dist --id io.example.app
```

The app is in `native`, made for the system that you run this on. [Install](install.md) says what the build needs, and [Your first app](first-app.md) goes on to the installer.
