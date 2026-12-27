/** ガイドのサイト（`mise run site:dev`）。ページは docs/ の Markdown をそのまま使う。見た目と作りは soroe のサイトに合わせる */
import { defineConfig, type DefaultTheme } from 'vitepress';

import { firstLanguageScript } from '../firstLanguage';
import { ENGLISH, JAPANESE } from '../locales';
import { BASE, FONT_CSS, REPO, SITE } from '../meta';
import { DOCS, LANGUAGES, PAGES, sidebar } from '../pages';
import { slugify } from '../slugify';

/** okeru（置ける）の印。台の上に置いたアプリ */
const icon =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='4' fill='%235b5bd6'/%3E%3Crect x='5' y='3.5' width='6' height='6' rx='1.5' fill='white'/%3E%3Crect x='3' y='11' width='10' height='1.5' rx='.75' fill='white'/%3E%3C/svg%3E";

type Tag = [string, Record<string, string>];

/** SNS などに貼られたときの、サイトの名前と絵 */
const SHARED: Tag[] = [
  ['meta', { property: 'og:site_name', content: 'okeru' }],
  ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
  [
    'meta',
    {
      property: 'og:image',
      content:
        'https://raw.githubusercontent.com/aozame-io/okeru/main/docs/images/samples-light.png',
    },
  ],
];

/** 日本語の訳がある、英語のページ */
const TRANSLATED = new Set(['index.md', ...PAGES.map((page) => `${page}.md`)]);

const [english, japanese] = LANGUAGES;

const nav = ({ nav: text }: typeof ENGLISH, base: string): DefaultTheme.NavItem[] => [
  {
    text: text.docs,
    link: `${base}guide`,
    activeMatch: `^${base}(?!reference|examples|$)`,
  },
  { text: text.reference, link: `${base}reference` },
  { text: text.examples, link: `${base}examples` },
];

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
  description: ENGLISH.description,
  lang: ENGLISH.lang,
  base: BASE,
  srcDir: DOCS,
  srcExclude: ['RELEASE.md'],
  rewrites: {
    'guide/README.md': 'guide.md',
    'guide/:page.md': ':page.md',
    'ja/guide/README.md': 'ja/guide.md',
    'ja/guide/:page.md': 'ja/:page.md',
  },
  cleanUrls: true,
  // `npm run preview` の http://localhost:4173 は、読む人の手元のもの
  ignoreDeadLinks: 'localhostLinks',
  lastUpdated: true,
  sitemap: { hostname: SITE },
  markdown: { anchor: { slugify } },
  head: [
    ['link', { rel: 'icon', href: icon }],
    // scripts/site.ts がビルドの最後に作る（site:dev には無く、端末のフォントになる）
    ['link', { rel: 'stylesheet', href: `${BASE}${FONT_CSS}` }],
    ['meta', { property: 'og:type', content: 'website' }],
  ],
  transformHead({ pageData, assets }) {
    const { relativePath, title } = pageData;
    const url = SITE + relativePath.replace(/(?:(^|\/)index)?\.md$/u, '$1');
    // 書体を先に取って、読み込み中に文字の形が変わるのを防ぐ
    const fonts = assets.filter((file) => /najimu-sans\.[\w-]+\.woff2$/u.test(file));
    const script: [string, Record<string, string>, string][] = TRANSLATED.has(relativePath)
      ? [['script', {}, firstLanguageScript(BASE)]]
      : [];
    return [
      ...script,
      ...fonts.map((href): Tag => [
        'link',
        { rel: 'preload', href, as: 'font', type: 'font/woff2', crossorigin: '' },
      ]),
      ...SHARED,
      ['link', { rel: 'canonical', href: url }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:url', content: url }],
    ];
  },
  locales: {
    root: { label: ENGLISH.label },
    ja: {
      label: JAPANESE.label,
      lang: JAPANESE.lang,
      description: JAPANESE.description,
      themeConfig: {
        ...JAPANESE.theme,
        nav: nav(JAPANESE, japanese.at),
        sidebar: sidebar(japanese),
      },
    },
  },
  themeConfig: {
    ...ENGLISH.theme,
    nav: nav(ENGLISH, english.at),
    sidebar: sidebar(english),
    socialLinks: [
      { icon: 'github', link: REPO },
      { icon: 'npm', link: 'https://www.npmjs.com/package/@okeru/pwa' },
    ],
    search: {
      provider: 'local',
      options: {
        miniSearch: { options: { tokenize } },
        locales: { ja: { translations: JAPANESE.search } },
      },
    },
  },
});
