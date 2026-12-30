/** ガイドのサイトの設定。サイトを作る仕組みは @najimu/docs、ページは docs/ の Markdown、色は docs/BRAND.md */
import { defineDocs } from '@najimu/docs';

import mobile from '../packages/mobile/package.json';
import pwa from '../packages/pwa/package.json';
import webview from '../packages/webview/package.json';
import { drawPackageHome } from './home';
import { ENGLISH, JAPANESE, NAMES, type Guide } from './locales';
import { CATALOG_DIR, DEMO_DIR, FONT_CSS, PREVIEWS_DIR, REPO, REPORT_DIR, SITE } from './meta';
import { drawSettingsFilm } from './settingsFilm';

const VERSIONS: Record<Guide, string> = {
  pwa: pwa.version,
  webview: webview.version,
  mobile: mobile.version,
};

const text = (key: keyof typeof ENGLISH.nav) => ({ en: ENGLISH.nav[key], ja: JAPANESE.nav[key] });

/** 上のバー。パッケージごとに違う */
const nav = (name: Guide) => [
  { text: text('guide'), link: `${name}/introduction.md` },
  { text: text('api'), link: `${name}/api/index.md` },
  ...(name === 'pwa' ? [{ text: text('examples'), link: 'pwa/examples.md' }] : []),
  { text: text('whatsNew'), link: `${name}/whats-new.md` },
  // ほかのパッケージへ移る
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
  folders: [DEMO_DIR, CATALOG_DIR, PREVIEWS_DIR, REPORT_DIR],
  icon: './docs/images/icon.svg',
  logo: './docs/images/icon.svg',
  // SNS やチャットにリンクを貼ったときの絵
  image: './docs/images/samples-light.png',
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
  // mobile には動画が無いので、@najimu/docs が描くまま
  pages: { 'pwa/index': drawPackageHome, 'webview/index': drawPackageHome },
  blocks: { Film: './site/Film.tsx', SettingsFilm: drawSettingsFilm },
  styles: ['./site/style.css'],
  // 日本語の書体。scripts/site.ts がビルドの最後に作る（site:dev には無く、端末のフォントになる）
  head: ({ base }) => [`<link rel="stylesheet" href="${base}${FONT_CSS}">`],
  out: 'site/dist',
  // 前から来ている人の選んだものが、そのまま残るように。明暗は、前のサイト（VitePress）と同じ
  storage: { language: 'okeru-site-language', theme: 'vitepress-theme-appearance' },
});
