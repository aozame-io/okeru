# 多言語対応

ページの中の文章は、お使いの翻訳ライブラリで切り替えられます。ここでは、ページの外に出るアプリ名と、okeru がページに表示する文章を多言語にする方法を説明します。

## 文章ごとの設定場所

| ユーザーに見えるもの                                                      | 設定する場所                                 | 言語の決まり方   |
| ------------------------------------------------------------------------- | -------------------------------------------- | ---------------- |
| アプリ名とショートカットの名前                                            | [マニフェスト](#アプリ名)の `name_localized` | ブラウザの言語   |
| [`install()`](install-button.md) が Safari などで表示するインストール手順 | [`startPwa()`](#インストール手順) の `texts` | ページの言語     |
| 通知                                                                      | [通知を送るコード](notifications.md)         | 送った文章の言語 |
| オフライン時のページ（`offline.html`）                                    | ページ自体                                   | 書いた文章の言語 |

[デスクトップアプリ](../webview/languages.md)と[スマートフォンのアプリ](../mobile/stores.md#多言語対応)も、同じマニフェストからアプリ名を読み取ります。

## アプリ名

マニフェストで、ほかの言語でのアプリ名を言語タグごとに指定します。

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

これは [Web 標準の書き方](https://developer.chrome.com/blog/manifest-localization)で、Chrome と Edge はバージョン 148 から対応しています。対応していないブラウザや、指定していない言語のユーザーには `name` が表示されます。`name` がどの言語かは `lang` で指定します。

## インストール手順

okeru には英語と日本語の手順が入っています。ほかの言語を追加したり、文章を変えたりするには、`texts` を指定します。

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

| `texts` のキー                            | 表示される場所                                  | 日本語での見出し   |
| ----------------------------------------- | ----------------------------------------------- | ------------------ |
| `addToHomeScreen`、`addToHomeScreenSteps` | iPhone と iPad                                  | `ホーム画面に追加` |
| `addToDock`、`addToDockSteps`             | Mac の Safari                                   | `Dock に追加`      |
| `openInBrowser`、`openInBrowserSteps`     | LINE など、インストールできないアプリ内ブラウザ | `ブラウザで開く`   |
| `close`                                   | 手順の下のボタン                                | `閉じる`           |

- 値には、`close: '完了'` のような全言語共通の文字列か、言語ごとの文章を指定します
- 手順は 1 つの文字列に、1 行に 1 つずつ書きます
- 指定しなかった文章と言語には、okeru の文章が使われます。どの言語にも当てはまらないユーザーには、英語で表示します
- 言語は `ko`、`pt-BR`、`zh-Hant` のように指定します。`zh-Hant` は台湾と香港、`zh-Hans` は中国のユーザーにも使われます

## 表示中に言語を切り替える

インストール手順は、`<html>` の `lang` の言語で表示します。`lang` がなければ、ブラウザの言語を使います。ユーザーがアプリの中で言語を切り替えたら、`lang` も変更してください。

```ts
document.documentElement.lang = 'ja';
```

`lang` は、スクリーンリーダーの読み上げなどにも使われます。Vite で作成したプロジェクトは `<html lang="en">` になっているため、日本語だけのアプリでも `ja` に変更してください。
