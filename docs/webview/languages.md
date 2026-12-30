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
| What the window says itself, such as before it closes               | [`texts`](#what-the-window-says)                                     | all                                                       |
| What the installer says itself                                      | [`texts.installer`](#what-the-installer-says)                        | Windows                                                   |
| The name in the [Microsoft Store](store.md)                         | `name_localized`. Reserve each of the names in Partner Center        | Windows                                                   |
| A notification, a menu, the tray, the title                         | [in the page](in-the-window.md), when you set it                     | all                                                       |

The language is that of the system. Only what the window says itself [goes with the page](#when-people-choose-the-language-in-the-app).

## The name of the app

```json
{
  "lang": "en",
  "name": "Notes",
  "name_localized": { "ja": "メモ帳", "zh-Hant": "筆記" }
}
```

It is the same [part of the web standard](../pwa/languages.md#the-name) as for the web. Write `lang` too: it says which language `name` is in. The folder of the app and what it stores do not depend on it.

## What the window says

Before it closes with changes that are not saved, when the page hangs, and in menus, the window has texts of its own in English, Japanese and Chinese. With `texts` you change them, or add a language:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    id: 'io.example.app',
    texts: {
      unsaved: { en: 'Your note is not saved yet.', ko: '메모가 아직 저장되지 않았습니다.' },
      close: { en: 'Close Anyway', ko: '닫기' },
      cancel: { ko: '취소' },
    },
  },
});
```

A plain string is for everyone, in every language. What you leave out stays as okeru says it. In a language that okeru does not know, write all texts of a question. If one is missing, the build tells you.

| Of `texts`                                                                                    | In English                                                                                                        | Where                                                                                     |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `unsaved`, with the buttons `close` and `cancel`                                              | `Changes that are not saved will be lost.`, `Close`, `Cancel`                                                     | A window closes that [asks first](files.md#ask-before-something-is-lost) (`beforeunload`) |
| `frozen`, with the buttons `wait` and `reload`                                                | `The app is not responding. If you reload it, changes that are not saved will be lost.`, `Wait`, `Reload`         | [The page hangs](recovery.md)                                                             |
| `crashed`, with the buttons `openAgain` and `close`                                           | `The app has stopped several times, so it was not reloaded.`, `Open Again`, `Close`                               | [The page crashes](recovery.md) again and again                                           |
| `changed`                                                                                     | `“{file}” was changed somewhere else after it was opened. If you replace it, those changes are lost. Replace it?` | [A file is saved](files.md) that was changed elsewhere                                    |
| `alreadyOpen`                                                                                 | `Another version of this app is open. Close it, and open this one again.`                                         | Windows, after an update                                                                  |
| `recent`                                                                                      | `Recent`                                                                                                          | Windows, in the menu of the icon in the taskbar                                           |
| `working`                                                                                     | `The app is working`                                                                                              | Linux, why the computer [stays awake](awake.md)                                           |
| `turnOn`, `addApp`                                                                            | The steps to allow something, one on each line                                                                    | macOS, [beside the settings](paste.md)                                                    |
| `quit`, `undo`, `redo`, `cut`, `copy`, `paste`, `selectAll`, `find`, `minimize`, `fullscreen` | `Quit`, `Undo` and so on                                                                                          | [Menus](menus.md), for a `role` without a `label`                                         |
| `edit`, `window`, `hide`, `closeWindow`, `findNext`, `findPrevious`                           | `Edit`, `Window`, `Hide {app}` and so on                                                                          | The menu of a Mac. `findNext` and `findPrevious` also on Linux                            |

`{file}` and `{app}` become the name of the file and of the app. The buttons of `alert()` and `confirm()` come from the system. Only on a Mac, `cancel` is on that of `confirm()` too.

### When people choose the language in the app

Set `lang` of the page, as is right on the web too. What the window says goes on in that language, in all windows of the app:

```ts
document.documentElement.lang = 'ko';
```

The `lang` that is written in your `index.html` does not count, for it is the same for everyone. Until the page sets one, and after it sets an empty one, the language is that of the system. The name of the app, and what the system or the installer asks, stay in the language of the system.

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
