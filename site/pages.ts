/** サイトのページの一覧。目次（docs/pwa/README.md と docs/webview/README.md、訳は docs/ja の同じ場所）から読む */
import { join } from 'node:path';

import { readSidebar } from '@najimu/docs';

import config from './docs.config';
import { NAMES } from './locales';

/** 見出しの id。GitHub と同じ作り方 */
export { slugify } from '@najimu/docs';

export const DOCS = join(import.meta.dirname, '../docs');

/** 言語ごとの、docs/ の中のフォルダ */
export const LANGUAGES = [
  { code: undefined, folder: '' },
  { code: 'ja', folder: 'ja/' },
] as const;

/** パッケージごとのトップページ。目次には無い */
export const HOMES: readonly string[] = NAMES.map((name) => `${name}/index.md`);

/** 目次にあるページ。`pwa/offline.md` など */
export const listed = async (code?: string): Promise<{ text: string; file: string }[]> => {
  const sections = await Promise.all(NAMES.map((name) => readSidebar(config, DOCS, code, name)));
  return sections.flat().flatMap(({ items }) =>
    items.map(({ text, link }) => ({
      text,
      file: link.slice(code === undefined ? 1 : code.length + 2),
    })),
  );
};

/** サイトでの場所。フォルダの入口は / で終わる */
export const addressOf = (file: string): string => file.replace(/(?:(^|\/)index)?\.md$/u, '$1');
