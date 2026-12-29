/** サイトの目次。順番と区切りはここで決める。ページの名前は Markdown の題名なので、ここには書かない */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DOCS = join(import.meta.dirname, '../docs');

/** パッケージごとに 1 つのガイド。soroe のガイドと同じく、はじめに・機能・公開・API・そのほかに分ける。`index` はフォルダの入口。パッケージのトップページ（HOMES）は、目次に出さない */
export const GUIDES = {
  pwa: [
    {
      title: { en: 'Get started', ja: 'はじめに' },
      pages: ['introduction', 'install', 'first-app', 'examples'],
    },
    {
      title: { en: 'Frameworks', ja: 'フレームワーク' },
      pages: [
        'frameworks/index',
        'frameworks/react',
        'frameworks/preact',
        'frameworks/vue',
        'frameworks/svelte',
        'frameworks/hono',
        'frameworks/nextjs',
        'frameworks/astro',
        'frameworks/sveltekit',
        'frameworks/nuxt',
      ],
    },
    {
      title: { en: 'Offline and updates', ja: 'オフラインと更新' },
      pages: ['offline', 'big-files', 'api-answers', 'server-pages', 'updates'],
    },
    {
      title: { en: 'Installing', ja: 'インストール対応' },
      pages: ['install-button', 'name-and-icon'],
    },
    {
      title: { en: 'Features', ja: '機能の追加' },
      pages: [
        'signing-in',
        'sending',
        'notifications',
        'sharing',
        'keep-awake',
        'always-open',
        'worker-code',
      ],
    },
    {
      title: { en: 'Test and publish', ja: 'テストと公開' },
      pages: ['testing', 'publish', 'doctor'],
    },
    {
      title: { en: 'API', ja: 'API' },
      pages: ['api/index', 'api/options', 'api/cli', 'api/page'],
    },
    {
      title: { en: 'More', ja: 'その他' },
      pages: ['troubleshooting', 'faq', 'moving', 'whats-new'],
    },
  ],
  webview: [
    {
      title: { en: 'Get started', ja: 'はじめに' },
      pages: ['introduction', 'install', 'first-app'],
    },
    {
      title: { en: 'In the window', ja: 'ウィンドウの機能' },
      pages: [
        'in-the-window',
        'files',
        'permissions',
        'menus',
        'tray',
        'shortcuts',
        'login',
        'limits',
      ],
    },
    {
      title: { en: 'Test and hand out', ja: 'テストと配布' },
      pages: ['testing', 'installer', 'signing', 'three-systems'],
    },
    {
      title: { en: 'API', ja: 'API' },
      pages: ['api/index', 'api/cli', 'api/pack', 'api/page', 'api/test'],
    },
    { title: { en: 'More', ja: 'その他' }, pages: ['faq', 'whats-new'] },
  ],
} as const;
export type Guide = keyof typeof GUIDES;
export const NAMES: readonly Guide[] = ['pwa', 'webview'];

/** パッケージごとのトップページ */
export const HOMES: readonly string[] = NAMES.map((name) => `${name}/index`);

/** docs/ の中の場所（拡張子なし）。`pwa/offline` など */
export const PAGES: readonly string[] = [
  ...HOMES,
  ...NAMES.flatMap((name) =>
    GUIDES[name].flatMap(({ pages }) => pages.map((page) => `${name}/${page}`)),
  ),
];

/** 言語ごとの、docs/ の中のフォルダと、サイトでの場所 */
export const LANGUAGES = [
  { code: 'en', folder: '', at: '/' },
  { code: 'ja', folder: 'ja', at: '/ja/' },
] as const;
type Language = (typeof LANGUAGES)[number];

export const fileOf = (page: string): string => `${page}.md`;
/** サイトでの場所。フォルダの入口は / で終わる */
export const addressOf = (page: string): string => page.replace(/(^|\/)index$/u, '$1');

/** ページの題名 */
export const titleIn = (text: string): string | undefined => /^# (.+)$/mu.exec(text)?.[1];

const titleOf = (folder: string, page: string): string =>
  // oxlint-disable-next-line node/no-sync -- VitePress の設定を読むときに 1 回だけ
  titleIn(readFileSync(join(DOCS, folder, fileOf(page)), 'utf8')) ?? page;

type Section = { text: string; collapsed: boolean; items: { text: string; link: string }[] };

/** 開いているガイドの目次だけを出す */
export const sidebar = ({ code, folder, at }: Language): Record<string, Section[]> =>
  Object.fromEntries(
    NAMES.map((name) => [
      `${at}${name}/`,
      GUIDES[name].map(({ title, pages }) => ({
        text: title[code],
        collapsed: false,
        items: pages.map((page) => ({
          text: titleOf(folder, `${name}/${page}`),
          link: at + addressOf(`${name}/${page}`),
        })),
      })),
    ]),
  );
