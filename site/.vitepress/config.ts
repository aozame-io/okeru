/** ガイドのサイト（`mise run site:dev`）。ページは docs/guide と docs/ja/guide の Markdown をそのまま使う */
import { defineConfig, type DefaultTheme } from 'vitepress';

import { DOCS, LANGUAGES, PAGES, titleOf } from '../pages';
import { slugify } from '../slugify';

const REPO = 'https://github.com/aozame-io/okeru';

/** サンプルアプリはこのサイトのページではないので、サイト内の画面遷移に乗せない */
const DEMO = { link: '/demo/', target: '_self' };

const [english, japanese] = LANGUAGES.map(({ folder, at }): DefaultTheme.SidebarItem[] =>
  PAGES.map((page) => ({ text: titleOf(folder, page), link: at + page })),
);

/**
 * 検索の索引と検索語を単語に分ける。VitePress の既定は空白と記号で切るだけで、日本語は 1 文がまるごと 1 語になる。
 * 文字列にしてブラウザにも渡されるので、外の変数を使わない（soroe と同じ）
 */
function tokenize(text: string): string[] {
  return text.split(/[\n\r\p{Z}\p{P}]+/u).flatMap((word) =>
    word.split(/([\p{sc=Han}\p{sc=Hira}\p{sc=Kana}ー々]+)/u).flatMap((part, index) => {
      if (index % 2 === 0) return part === '' ? [] : [part];
      const pairs = Array.from(part.matchAll(/(?=(..))/gu), ([, pair]) => pair ?? '');
      return pairs.length === 0 ? [part] : pairs;
    }),
  );
}

export default defineConfig({
  title: 'okeru',
  description: 'Makes a web app installable and usable offline, whatever it is built with.',
  lang: 'en',
  base: '/okeru/',
  srcDir: DOCS,
  srcExclude: ['RELEASE.md'],
  rewrites: {
    'guide/README.md': 'index.md',
    'guide/:page.md': ':page.md',
    'ja/guide/README.md': 'ja/index.md',
    'ja/guide/:page.md': 'ja/:page.md',
  },
  cleanUrls: true,
  // `npm run preview` の http://localhost:4173 は、読む人の手元のもの
  ignoreDeadLinks: 'localhostLinks',
  markdown: { anchor: { slugify } },
  locales: {
    root: { label: 'English' },
    ja: {
      label: '日本語',
      lang: 'ja',
      description:
        'Web アプリを、インストールできて、つながらなくても使えるようにするパッケージ。何で作っていても使えます。',
      themeConfig: {
        nav: [{ text: 'サンプルアプリ', ...DEMO }],
        ...(japanese === undefined ? {} : { sidebar: japanese }),
        outline: { level: [2, 3], label: 'このページの内容' },
        docFooter: { prev: '前のページ', next: '次のページ' },
        darkModeSwitchLabel: '明るさ',
        sidebarMenuLabel: '目次',
        returnToTopLabel: '上に戻る',
      },
    },
  },
  themeConfig: {
    nav: [{ text: 'Sample apps', ...DEMO }],
    ...(english === undefined ? {} : { sidebar: english }),
    outline: [2, 3],
    socialLinks: [{ icon: 'github', link: REPO }],
    search: {
      provider: 'local',
      options: {
        miniSearch: { options: { tokenize } },
        locales: {
          ja: { translations: { button: { buttonText: '検索', buttonAriaLabel: '検索' } } },
        },
      },
    },
  },
});
