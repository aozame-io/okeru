# In many languages

The texts of your page are yours, and any library for translations works. This page is about the texts that people see outside of it. Each of them can be in as many languages as you like.

There is one way to write them. Where a text goes, write the text, or one for each language:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    id: 'io.example.app',
    allow: {
      camera: { en: 'To take photos for your notes', ja: 'メモに付ける写真を撮るため' },
      notifications: true,
    },
    fileMenu: [
      { name: { en: 'Open as a note', ja: 'メモとして開く' }, url: '/open', files: ['.txt'] },
    ],
    installer: {
      license: { en: 'terms.txt', ja: 'terms.ja.txt' },
      welcome: { en: 'welcome.txt', ja: 'welcome.ja.txt' },
    },
  },
});
```

Whoever speaks none of the languages gets English. Where there is no English, they get the first one that you wrote.

## Where each text is written

| What people see                                                     | Where it is written                                                  | Systems                                                   |
| ------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------- |
| The name of the app                                                 | [`name_localized`](../pwa/languages.md#the-name) in the manifest     | all. On Windows, it is the language of the installer      |
| Why the app wants the camera, the microphone and others             | [`allow`](permissions.md)                                            | macOS. The others ask in words of their own               |
| The entries in [the menu of a file](files.md#in-the-menu-of-a-file) | `name` in `fileMenu`                                                 | macOS and Windows                                         |
| The terms, and the text that the installer shows first              | `license` and `welcome` in [`installer`](installer.md#make-it-yours) | Windows and a `.pkg`. A `.dmg` and a `.deb` have one text |
| What the installer says itself                                      | [`texts.installer`](#what-the-installer-says)                        | Windows                                                   |
| The name in the [Microsoft Store](store.md)                         | `name_localized`. Reserve each of the names in Partner Center        | Windows                                                   |
| A notification, a menu, the tray, the title                         | [in the page](in-the-window.md), when you set it                     | all                                                       |

The language is that of the system. What the window says itself, such as before it closes with changes that are not saved, is in English, Japanese or Chinese, and cannot be changed yet.

## The name of the app

```json
{
  "lang": "en",
  "name": "Notes",
  "name_localized": { "ja": "メモ帳", "zh-Hant": "筆記" }
}
```

It is the same [part of the web standard](../pwa/languages.md#the-name) as for the web. Write `lang` too: it says which language `name` is in. The folder of the app and what it stores do not depend on it.

## What the installer says

The installer for Windows has English, Japanese and Chinese, and every other language in which your app has a text. Most of what it says comes from NSIS, which knows more than 50 languages. The rest is in `texts.installer`:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    id: 'io.example.app',
    texts: {
      installer: {
        desktop: { ko: '바탕 화면에 바로 가기 만들기' },
        isOpen: { ko: '앱이 열려 있습니다. 닫은 다음 다시 시도하세요.' },
      },
    },
  },
});
```

| Of `texts.installer`     | In English                                                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `isOpen`                 | `The app is open. Close it, and try again.`                                                                           |
| `desktop`                | `Put a shortcut on the desktop`                                                                                       |
| `wrongFolder`            | `The app cannot be put into this folder. Choose another one.`                                                         |
| `forWhom`, `forWhomMore` | with [`choices`](installer.md#let-people-choose): `Who is it for?` and `Choose who can use the app on this computer.` |
| `onlyMe`, `everyone`     | with `choices`: `Only for me` and `For everyone who uses this computer (an administrator has to allow it)`            |

What you leave out stays as okeru says it.

## Languages

A language is a tag as on the web, such as `ko`, `pt-BR` or `zh-Hant`. `zh-Hant` is also for Taiwan and Hong Kong, and `zh-Hans` for China.
