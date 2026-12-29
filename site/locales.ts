/** サイトの言葉。設定（Bun）と画面（ブラウザ）の両方が読むので、ここには値だけを書く */
import type { DefaultTheme } from 'vitepress';

export type Locale = {
  /** 言語メニューに出す名前 */
  label: string;
  lang: string;
  description: string;
  /** 上のメニュー。`packages` は、もう片方のパッケージへの切り替え */
  nav: { guide: string; api: string; examples: string; whatsNew: string; packages: string };
  /** パッケージのトップページの絵。`watch` を押すと、紹介の動画になる */
  picture: { pwa: { alt: string; watch: string }; webview: { alt: string } };
  /** パッケージごとの説明（検索エンジンや SNS に出る） */
  descriptions: { pwa: string; webview: string };
  /** 「ページをコピー」と、AI が読む llms.txt（site/llms.ts）。`{package}` にパッケージの名前が入る */
  markdown: {
    copy: string;
    copied: string;
    refused: string;
    /** ボタンの横のメニュー */
    more: string;
    open: string;
    link: string;
    all: string;
    about: string;
    languages: string;
  };
  theme: DefaultTheme.Config;
};

export const ENGLISH: Locale = {
  label: 'English',
  lang: 'en',
  description: "Two packages that put your web app on people's devices.",
  nav: {
    guide: 'Guide',
    api: 'API',
    examples: 'Sample apps',
    whatsNew: "What's new",
    packages: 'Packages',
  },
  picture: {
    pwa: {
      alt: 'Three apps made with okeru on phones: a list of things to do, a household budget and a calendar',
      watch: 'Watch the overview (1 min)',
    },
    webview: { alt: 'A household budget made with okeru, in a window of its own on Linux' },
  },
  descriptions: {
    pwa: 'Makes a web app installable and usable offline, whatever it is built with.',
    webview: 'Makes a built web app a desktop app for macOS, Windows and Linux.',
  },
  markdown: {
    copy: 'Copy page',
    copied: 'Copied',
    refused: 'It could not be copied. Open the page as Markdown and copy it there.',
    more: 'This page as Markdown',
    open: 'Open as Markdown',
    link: 'Copy the link to the Markdown',
    all: 'All pages of {package} (llms.txt)',
    about: 'The guide of {package}. Every link below is a page as Markdown.',
    languages: 'Other languages',
  },
  theme: {
    outline: [2, 3],
    footer: { message: 'Released under the MIT License.' },
  },
};

export const JAPANESE: Locale & {
  search: NonNullable<DefaultTheme.LocalSearchOptions['translations']>;
} = {
  label: '日本語',
  lang: 'ja',
  description: 'Web アプリをユーザーの端末に届けるための、2 つのパッケージ。',
  nav: {
    guide: 'ガイド',
    api: 'API',
    examples: 'サンプルアプリ',
    whatsNew: '新着情報',
    packages: 'パッケージ',
  },
  picture: {
    pwa: {
      alt: 'okeru で作った 3 つのアプリをスマートフォンに表示した画像。ToDo リスト、家計簿、カレンダー',
      watch: '動画で見る（1 分半）',
    },
    webview: { alt: 'okeru で作った家計簿アプリを、Linux の専用ウィンドウで開いた画像' },
  },
  descriptions: {
    pwa: 'どのフレームワークで作った Web アプリも、インストールできて、オフラインでも使えるようにします。',
    webview: 'ビルドした Web アプリを、macOS・Windows・Linux のデスクトップアプリにします。',
  },
  markdown: {
    copy: 'ページをコピー',
    copied: 'コピーしました',
    refused: 'コピーできませんでした。Markdown で開いて、そこからコピーしてください。',
    more: 'このページの Markdown',
    open: 'Markdown で開く',
    link: 'Markdown の URL をコピー',
    all: '{package} の全ページの一覧（llms.txt）',
    about: '{package} のガイドです。以下のリンク先は、各ページの Markdown です。',
    languages: 'ほかの言語',
  },
  theme: {
    outline: { level: [2, 3], label: 'このページの内容' },
    docFooter: { prev: '前のページ', next: '次のページ' },
    lastUpdated: { text: '最終更新' },
    footer: { message: 'MIT ライセンスで公開しています。' },
    langMenuLabel: '言語を切り替える',
    returnToTopLabel: 'ページの先頭へ戻る',
    sidebarMenuLabel: 'メニュー',
    darkModeSwitchLabel: '外観',
    lightModeSwitchTitle: 'ライトモードに切り替える',
    darkModeSwitchTitle: 'ダークモードに切り替える',
    skipToContentLabel: '本文へ移動',
    notFound: {
      title: 'ページが見つかりません',
      quote: 'URL が変わったか、ページが削除された可能性があります。',
      linkLabel: 'トップページへ',
      linkText: 'トップページへ戻る',
    },
  },
  search: {
    button: { buttonText: '検索', buttonAriaLabel: 'ドキュメントを検索' },
    modal: {
      displayDetails: '詳細を表示',
      resetButtonTitle: '検索をリセット',
      backButtonTitle: '検索を閉じる',
      noResultsText: '見つかりませんでした:',
      footer: { selectText: '開く', navigateText: '移動', closeText: '閉じる' },
    },
  },
};
