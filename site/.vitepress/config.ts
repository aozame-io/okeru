/** ガイドのサイト（`mise run site:dev`）。ページは docs/ の Markdown をそのまま使う。作りは soroe のサイトに合わせ、色は okeru のもの */
import { defineConfig, type DefaultTheme } from 'vitepress';

import { firstLanguageScript } from '../firstLanguage';
import { ENGLISH, JAPANESE } from '../locales';
import { BASE, FONT_CSS, REPO, SITE } from '../meta';
import { DOCS, fileOf, LANGUAGES, NAMES, PAGES, sidebar, type Guide } from '../pages';
import { slugify } from '../slugify';

/** okeru（置ける）の印。元の絵は docs/images/icon.svg（docs/BRAND.md） */
const svg = await Bun.file(new URL('../../docs/images/icon.svg', import.meta.url)).text();
const icon = `data:image/svg+xml,${encodeURIComponent(svg.trim())}`;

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
const TRANSLATED = new Set(['index.md', ...PAGES.map(fileOf)]);

const [english, japanese] = LANGUAGES;

/** どちらのパッケージの中でもないページ（入口と 404）の、上のメニュー */
const packages = (base: string): DefaultTheme.NavItemWithLink[] =>
  NAMES.map((name) => ({ text: `@okeru/${name}`, link: `${base}${name}/` }));

/** パッケージの中では、そのパッケージのものだけを出す。もう片方へは「パッケージ」から移る */
const navOf = (
  { nav: text }: typeof ENGLISH,
  base: string,
  name: Guide,
): DefaultTheme.NavItem[] => {
  const at = `${base}${name}/`;
  return [
    {
      text: text.guide,
      link: `${at}introduction`,
      activeMatch: `^${at}(?!api/|examples|whats-new|$)`,
    },
    { text: text.api, link: `${at}api/`, activeMatch: `^${at}api/` },
    ...(name === 'pwa' ? [{ text: text.examples, link: `${at}examples` }] : []),
    { text: text.whatsNew, link: `${at}whats-new` },
    { text: text.packages, items: packages(base) },
  ];
};

const links = (npm: string): DefaultTheme.SocialLink[] => [
  { icon: 'github', link: REPO },
  { icon: 'npm', link: npm },
];

/** パッケージごとに変えるもの。キーは docs/ の中のフォルダ */
const ofPackages = Object.fromEntries(
  LANGUAGES.flatMap(({ code, at }) => {
    const words = code === 'ja' ? JAPANESE : ENGLISH;
    return NAMES.map((name) => [
      `${at}${name}/`,
      {
        title: `@okeru/${name}`,
        description: words.descriptions[name],
        themeConfig: {
          logoLink: `${at}${name}/`,
          nav: navOf(words, at, name),
          socialLinks: links(`https://www.npmjs.com/package/@okeru/${name}`),
        },
      },
    ]);
  }),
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

/** 検索では、いま開いているパッケージのページを上に出す。文字列にしてブラウザに渡されるので、外の変数を使わない */
function boostDocument(id: string): number {
  const here = /\/(?:pwa|webview)\//u.exec(globalThis.location.pathname)?.[0];
  return here !== undefined && id.includes(here) ? 10 : 1;
}

export default defineConfig({
  title: 'okeru',
  description: ENGLISH.description,
  lang: ENGLISH.lang,
  base: BASE,
  srcDir: DOCS,
  srcExclude: ['BRAND.md', 'DATA.md', 'RELEASE.md'],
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
        nav: packages(japanese.at),
        sidebar: sidebar(japanese),
      },
    },
  },
  additionalConfig: ofPackages,
  themeConfig: {
    ...ENGLISH.theme,
    nav: packages(english.at),
    sidebar: sidebar(english),
    socialLinks: links('https://www.npmjs.com/org/okeru'),
    search: {
      provider: 'local',
      options: {
        miniSearch: { options: { tokenize }, searchOptions: { boostDocument } },
        locales: { ja: { translations: JAPANESE.search } },
      },
    },
  },
});
