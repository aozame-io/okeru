---
layout: home
title: Make a web app an app for phones
hero:
  name: '@okeru/mobile'
  text: Your web app as an app for phones
  tagline: Make projects for Xcode and Android Studio from the web app that you have built. You write no Swift and no Java.
  actions:
    - theme: brand
      text: Get started
      link: /mobile/introduction
    - theme: alt
      text: Settings
      link: /mobile/api/
features:
  - title: iPhone, iPad and Android
    details: One command writes a project for Xcode and one for Android Studio. Another one builds the app and opens it.
    link: /mobile/introduction
  - title: Opens without a network
    details: All of the web app is in the app, so it opens at once, with or without a network.
    link: /mobile/in-the-app
  - title: Only what you allow
    details: The app names what it wants to use, such as the camera. Everything else is refused.
    link: /mobile/api/
---

## Open what you have built

On a Mac with Xcode:

```sh
bun add -d @okeru/mobile@alpha
bun run build
bunx @okeru/mobile dist --id io.example.app
bunx @okeru/mobile run iphone
```

The app opens on a simulator. [What has been tried](introduction.md#what-has-been-tried) says where the package itself was tested: only on simulators and an emulator so far, and not on a real phone.
