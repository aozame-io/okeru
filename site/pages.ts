/** ガイドの目次。順番はここで決める。名前は Markdown の題名なので、ここには書かない */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DOCS = join(import.meta.dirname, '../docs');
/** README.md は入口なので、目次の外 */
export const PAGES = [
  'first-app',
  'frameworks',
  'offline',
  'updates',
  'installing',
  'signing-in',
  'sending',
  'notifications',
  'sharing',
  'window',
  'troubleshooting',
  'reference',
];

/** 言語ごとの、docs/ の中のフォルダと、サイトでの場所 */
export const LANGUAGES = [
  { folder: 'guide', at: '/' },
  { folder: 'ja/guide', at: '/ja/' },
] as const;

export const titleOf = (folder: string, page: string): string =>
  // oxlint-disable-next-line node/no-sync -- VitePress の設定を読むときに 1 回だけ
  /^# (.+)$/mu.exec(readFileSync(join(DOCS, folder, `${page}.md`), 'utf8'))?.[1] ?? page;
