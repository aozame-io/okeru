/** サイトの目次。順番と区切りはここで決める。ページの名前は Markdown の題名なので、ここには書かない */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DOCS = join(import.meta.dirname, '../docs');

/** `guide` は、ガイドの入口（README.md） */
const SECTIONS = [
  {
    title: { en: 'Get started', ja: 'はじめに' },
    pages: ['guide', 'first-app', 'frameworks', 'moving', 'examples'],
  },
  {
    title: { en: 'Features', ja: '機能' },
    pages: [
      'offline',
      'updates',
      'installing',
      'signing-in',
      'sending',
      'notifications',
      'sharing',
      'window',
    ],
  },
  { title: { en: 'Look up', ja: '調べる' }, pages: ['troubleshooting', 'reference'] },
] as const;

export const PAGES: readonly string[] = SECTIONS.flatMap(({ pages }) => pages);

/** 言語ごとの、docs/ の中のフォルダと、サイトでの場所 */
export const LANGUAGES = [
  { code: 'en', folder: 'guide', at: '/' },
  { code: 'ja', folder: 'ja/guide', at: '/ja/' },
] as const;
type Language = (typeof LANGUAGES)[number];

export const fileOf = (page: string): string => (page === 'guide' ? 'README.md' : `${page}.md`);

const titleOf = (folder: string, page: string): string =>
  // oxlint-disable-next-line node/no-sync -- VitePress の設定を読むときに 1 回だけ
  /^# (.+)$/mu.exec(readFileSync(join(DOCS, folder, fileOf(page)), 'utf8'))?.[1] ?? page;

type Section = { text: string; collapsed: boolean; items: { text: string; link: string }[] };

export const sidebar = ({ code, folder, at }: Language): Section[] =>
  SECTIONS.map(({ title, pages }) => ({
    text: title[code],
    collapsed: false,
    items: pages.map((page) => ({ text: titleOf(folder, page), link: at + page })),
  }));
