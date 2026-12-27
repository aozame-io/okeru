/** サイトの言葉。設定（Bun）と画面（ブラウザ）の両方が読むので、ここには値だけを書く */
import type { DefaultTheme } from 'vitepress';

type Locale = {
  /** 言語メニューに出す名前 */
  label: string;
  lang: string;
  description: string;
  nav: { docs: string; reference: string; examples: string };
  /** トップページの絵 */
  picture: { alt: string; open: string };
  theme: DefaultTheme.Config;
};

export const ENGLISH: Locale = {
  label: 'English',
  lang: 'en',
  description: 'Makes a web app installable and usable offline, whatever it is built with.',
  nav: { docs: 'Docs', reference: 'API', examples: 'Sample apps' },
  picture: {
    alt: 'Three apps made with okeru on phones: a list of things to do, a household budget and a calendar',
    open: 'Open the sample apps',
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
  description:
    'Web アプリを、インストールできて、つながらなくても使えるようにするパッケージ。何で作っていても使えます。',
  nav: { docs: 'ドキュメント', reference: 'API', examples: 'サンプルアプリ' },
  picture: {
    alt: 'okeru で作った 3 つのアプリをスマートフォンに並べた絵。やることの一覧、家計簿、予定表',
    open: 'サンプルアプリを開く',
  },
  theme: {
    outline: { level: [2, 3], label: 'このページの内容' },
    docFooter: { prev: '前のページ', next: '次のページ' },
    lastUpdated: { text: '最終更新' },
    footer: { message: 'MIT ライセンスで公開しています。' },
    langMenuLabel: '言語を変える',
    returnToTopLabel: 'ページの先頭へ戻る',
    sidebarMenuLabel: 'メニュー',
    darkModeSwitchLabel: '外観',
    lightModeSwitchTitle: 'ライトモードにする',
    darkModeSwitchTitle: 'ダークモードにする',
    skipToContentLabel: '本文へ移動',
    notFound: {
      title: 'ページが見つかりません',
      quote: 'URL が変わったか、ページが無くなった可能性があります。',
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
