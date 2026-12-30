# 多言語対応

ページの中の文章は、お使いの翻訳ライブラリで切り替えられます。ここでは、アプリ名やインストーラーなど、ページの外でユーザーに見える文章を多言語にする方法を説明します。

書き方はどこでも同じです。文字列を書く場所に、言語ごとの文章を指定できます。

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

どの言語にも当てはまらないユーザーには、英語で表示します。英語を指定していない場合は、最初に書いた言語を使います。

## 文章ごとの設定場所

| ユーザーに見えるもの                                                        | 設定する場所                                                               | 対象の OS                                               |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------- |
| アプリ名                                                                    | マニフェストの [`name_localized`](../pwa/languages.md#アプリ名)            | すべて（Windows ではインストーラーの言語になる）        |
| カメラやマイクなどを使う理由                                                | [`allow`](permissions.md)                                                  | macOS（ほかの OS では、理由は表示されない）             |
| [ファイルの右クリックメニュー](files.md#ファイルの右クリックメニュー)の項目 | `fileMenu` の `name`                                                       | macOS、Windows                                          |
| 使用許諾と、インストーラーが最初に表示する文章                              | [`installer`](installer.md#表示をカスタマイズする) の `license`、`welcome` | Windows と `.pkg`（`.dmg` と `.deb` は 1 つの言語だけ） |
| インストーラーのボタンやメッセージ                                          | [`texts.installer`](#インストーラーの文章)                                 | Windows                                                 |
| [Microsoft Store](store.md) 版のアプリ名                                    | `name_localized`（パートナー センターで、言語ごとの名前も予約する）        | Windows                                                 |
| 通知、メニュー、トレイ、タイトル                                            | [ページのコード](in-the-window.md)                                         | すべて                                                  |

OS の言語に合わせて表示されます。未保存の変更があるときの確認など、ウィンドウ自体が表示する文章は英語、日本語、中国語に対応していて、まだ変更できません。

## アプリ名

```json
{
  "lang": "en",
  "name": "Notes",
  "name_localized": { "ja": "メモ帳", "zh-Hant": "筆記" }
}
```

Web アプリと同じ、[Web 標準の書き方](../pwa/languages.md#アプリ名)です。`name` がどの言語かを示す `lang` も指定してください。アプリのフォルダー名や、アプリが保存したデータの場所は、言語によって変わりません。

## インストーラーの文章

Windows のインストーラーは、英語、日本語、中国語と、アプリの文章を指定した言語に対応します。ほとんどの文章は NSIS に含まれていて、50 以上の言語に対応しています。okeru が追加した文章は、`texts.installer` で指定します。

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

| `texts.installer` のキー | 日本語での文章                                                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isOpen`                 | `アプリが開いています。閉じてから、もう一度お試しください。`                                                                                                   |
| `desktop`                | `デスクトップにショートカットを作る`                                                                                                                           |
| `wrongFolder`            | `このフォルダーには入れられません。別のフォルダーを選んでください。`                                                                                           |
| `forWhom`、`forWhomMore` | [`choices`](installer.md#インストール方法をユーザーが選べるようにする) を指定した場合の `だれが使いますか` と `このパソコンでアプリを使う人を選んでください。` |
| `onlyMe`、`everyone`     | `choices` を指定した場合の `自分だけ` と `このパソコンを使う全員（管理者の許可が要ります）`                                                                    |

指定しなかった文章と言語には、okeru の文章が使われます。

## 言語の指定

言語は、`ko`、`pt-BR`、`zh-Hant` のように、Web と同じ言語タグで指定します。`zh-Hant` は台湾と香港、`zh-Hans` は中国のユーザーにも使われます。
