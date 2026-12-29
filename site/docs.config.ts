/** ガイドのサイトの設定。サイトを作る仕組みは @najimu/docs、ページは docs/ の Markdown、色は docs/BRAND.md */
import { defineDocs, type ExpandedPage } from '@najimu/docs';

import pwa from '../packages/pwa/package.json';
import webview from '../packages/webview/package.json';
import { drawPackageHome } from './home';
import { ENGLISH, JAPANESE, NAMES, type Guide } from './locales';
import { DEMO_DIR, FONT_CSS, REPO, REPORT_DIR, SITE } from './meta';

const VERSIONS: Record<Guide, string> = { pwa: pwa.version, webview: webview.version };

/** GitHub の注意書き（`> [!WARNING]`）の、サイトでの箱 */
const BOXES: Readonly<Record<string, string>> = {
  NOTE: 'info',
  TIP: 'tip',
  IMPORTANT: 'info',
  WARNING: 'warning',
  CAUTION: 'danger',
};

/**
 * パッケージのトップページには Markdown が無いので、AI に渡す Markdown では画面の URL へつなぐ。
 * @najimu/docs がそうするようになったら消す
 */
const withHomes = (markdown: string, file: string): string =>
  markdown.replaceAll(
    /\]\(\.\.\/(pwa|webview)\/index\.md\)/gu,
    (_, name: string) => `](${SITE}${file.startsWith('ja/') ? 'ja/' : ''}${name}/)`,
  );

/** 原文は GitHub でも読めるように、GitHub の書き方のままにしてある */
const withBoxes = (markdown: string, { file, language, for: reader }: ExpandedPage): string =>
  reader === 'ai'
    ? withHomes(markdown, file)
    : markdown.replaceAll(
        /^> \[!(\w+)\]\n((?:>.*(?:\n|$))+)/gmu,
        (whole, kind: string, quoted: string) => {
          const { [kind]: box } = BOXES;
          if (box === undefined) return whole;
          const { important } = language === 'ja' ? JAPANESE : ENGLISH;
          const title = kind === 'IMPORTANT' ? ` ${important}` : '';
          return `::: ${box}${title}\n${quoted.replaceAll(/^> ?/gmu, '')}\n:::\n`;
        },
      );

const text = (key: keyof typeof ENGLISH.nav) => ({ en: ENGLISH.nav[key], ja: JAPANESE.nav[key] });

/** 上のバー。パッケージごとに違う */
const nav = (name: Guide) => [
  { text: text('guide'), link: `${name}/introduction.md` },
  { text: text('api'), link: `${name}/api/index.md` },
  ...(name === 'pwa' ? [{ text: text('examples'), link: 'pwa/examples.md' }] : []),
  { text: text('whatsNew'), link: `${name}/whats-new.md` },
  // もう片方のパッケージへ移る
  ...NAMES.filter((other) => other !== name).map((other) => ({
    text: `@okeru/${other}`,
    link: `${other}/index.md`,
  })),
];

export default defineDocs({
  name: 'okeru',
  url: SITE,
  repository: REPO,
  languages: {
    en: { label: 'English', lang: 'en', description: ENGLISH.description },
    ja: { label: '日本語', lang: 'ja', description: JAPANESE.description },
  },
  links: [{ text: 'llms.txt', href: `${SITE}llms.txt` }],
  footer: { en: ENGLISH.footer, ja: JAPANESE.footer },
  // docs/ の直下にあるのは、入口（index.md）のほかは、開発する人のためのもの
  exclude: ['BRAND.md', 'DATA.md', 'RELEASE.md', 'features.md'],
  folders: [DEMO_DIR, REPORT_DIR],
  icon: './docs/images/icon.svg',
  logo: './docs/images/icon.svg',
  theme: {
    bg: { light: '#f7f7f6', dark: '#1b1b1d' },
    accent: { light: '#b54302', dark: '#ffa887' },
    accentText: { light: '#943500', dark: '#ffa887' },
    onAccent: { light: '#ffffff', dark: '#291107' },
  },
  nav: NAMES.map((name) => ({ text: `@okeru/${name}`, link: `${name}/index.md` })),
  guides: Object.fromEntries(
    NAMES.map((name) => [
      name,
      {
        name: `@okeru/${name}`,
        description: { en: ENGLISH.descriptions[name], ja: JAPANESE.descriptions[name] },
        package: `@okeru/${name}`,
        version: VERSIONS[name],
        nav: nav(name),
      },
    ]),
  ),
  pages: { 'pwa/index': drawPackageHome, 'webview/index': drawPackageHome },
  blocks: { Film: './site/Film.tsx' },
  styles: ['./site/style.css'],
  // 日本語の書体。scripts/site.ts がビルドの最後に作る（site:dev には無く、端末のフォントになる）
  head: ({ base }) => [
    `<link rel="stylesheet" href="${base}${FONT_CSS}">`,
    `<meta property="og:image" content="${SITE}images/samples-light.png">`,
  ],
  expand: withBoxes,
  out: 'site/dist',
  // 前から来ている人の選んだものが、そのまま残るように。明暗は、前のサイト（VitePress）と同じ
  storage: { language: 'okeru-site-language', theme: 'vitepress-theme-appearance' },
});
