# In many languages

The texts of your page are yours, and any library for translations works. This page is about the texts that people see outside of it: the name of the app, and what okeru says in the page.

## Where each text is written

| What people see                                                 | Where it is written                                 | Whose language counts   |
| --------------------------------------------------------------- | --------------------------------------------------- | ----------------------- |
| The name of the app and its shortcuts                           | `name_localized` in the [manifest](#the-name)       | that of the browser     |
| The steps that [`install()`](install-button.md) shows in Safari | `texts` of [`startPwa()`](#the-steps-to-install-it) | that of the page        |
| A notification                                                  | [where you send it](notifications.md)               | the one you send it in  |
| The page without a network (`offline.html`)                     | in the page itself                                  | the one you write it in |

An app with [a window of its own](../webview/languages.md) or on [phones](../mobile/stores.md#in-many-languages) reads the same names from the manifest.

## The name

Put the other languages beside the name, by their tags:

```json
{
  "lang": "en",
  "name": "Notes",
  "short_name": "Notes",
  "name_localized": { "ja": "メモ帳", "zh-Hant": "筆記" },
  "short_name_localized": { "ja": "メモ" },
  "shortcuts": [{ "name": "New note", "name_localized": { "ja": "新しいメモ" }, "url": "/new" }]
}
```

This is [a part of the web standard](https://developer.chrome.com/blog/manifest-localization). Chrome and Edge know it from version 148 on. Others show `name`, and so does every browser to those whose language is not there. `lang` says which language `name` is in.

## The steps to install it

okeru has them in English and Japanese. Add other languages, or write them in your own words:

```ts
import { startPwa } from '@okeru/pwa';

startPwa({
  texts: {
    addToHomeScreen: { ko: '홈 화면에 추가' },
    addToHomeScreenSteps: {
      ko: `공유 버튼을 누릅니다.
“홈 화면에 추가”를 선택합니다.
“추가”를 누릅니다.`,
    },
    close: { ko: '닫기' },
  },
});
```

| Of `texts`                                | Where it is shown                                    | In English                         |
| ----------------------------------------- | ---------------------------------------------------- | ---------------------------------- |
| `addToHomeScreen`, `addToHomeScreenSteps` | on an iPhone and an iPad                             | `Add this app to your Home Screen` |
| `addToDock`, `addToDockSteps`             | in Safari on a Mac                                   | `Add this app to the Dock`         |
| `openInBrowser`, `openInBrowserSteps`     | in an app that cannot install anything, such as LINE | `Open this page in your browser`   |
| `close`                                   | on the button under the steps                        | `Close`                            |

- Each can be one text for everyone, such as `close: 'Done'`, or one for each language
- The steps are one text, with one step on each line
- What you leave out stays as okeru says it. Whoever speaks none of the languages gets English
- A language can be as in `ko`, `pt-BR` or `zh-Hant`. `zh-Hant` is also for Taiwan and Hong Kong, and `zh-Hans` for China

## Change the language while the app is open

The steps are in the language of the page, which is `lang` of `<html>`. Without it, it is the language of the browser. Set it when people choose another language:

```ts
document.documentElement.lang = 'ja';
```

Screen readers and hyphenation need it too. New projects of Vite have `<html lang="en">`, so change it even if your app has only one language.
