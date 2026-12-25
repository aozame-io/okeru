/** ガイド（docs/guide と docs/ja/guide）が、中身とも訳とも食い違わないこと。コードの型は e2e/install.test.ts が見る */
/* oxlint-disable no-await-in-loop -- 数えるほどのファイルを順に見る */
import { describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';

import { codeIn } from '../e2e/guide';
import { png } from '../e2e/site';
import { DOCS, LANGUAGES, PAGES } from '../site/pages';
import { slugify } from '../site/slugify';
import { finish } from '../src/finish';
import type { Manifest } from '../src/manifest';

const read = (folder: string, page: string): Promise<string> =>
  readFile(join(DOCS, folder, page), 'utf8');
const files = ['README.md', ...PAGES.map((page) => `${page}.md`)];

LANGUAGES.forEach(({ folder }) => {
  test(`${folder}: 目次に無いページも、ページの無い目次も無い`, async () => {
    const there = await readdir(join(DOCS, folder));
    expect(there.toSorted()).toEqual(files.toSorted());
  });
});

files.forEach((file) => {
  test(`${file}: 訳のコードと見出しの数が、原文と同じ`, async () => {
    const [english = '', japanese = ''] = await Promise.all(
      LANGUAGES.map(({ folder }) => read(folder, file)),
    );
    expect(codeIn(japanese)).toEqual(codeIn(english));
    const levels = (text: string): string[] =>
      Array.from(withoutCode(text).matchAll(/^(#+) /gmu), ([, marks = '']) => marks);
    expect(levels(japanese)).toEqual(levels(english));
    const warnings = (text: string): string[] =>
      Array.from(text.matchAll(/^> \[!(\w+)\]$/gmu), ([, kind = '']) => kind);
    expect(warnings(japanese)).toEqual(warnings(english));
  });
});

const withoutCode = (text: string): string => text.replaceAll(/^[> ]*```.*?^[> ]*```$/gmsu, '');
const anchorsIn = (text: string): Set<string> =>
  new Set(Array.from(withoutCode(text).matchAll(/^#+ (.+)$/gmu), ([, name = '']) => slugify(name)));

test('リンクの先のファイルと見出しがある', async () => {
  const all = [
    '../README.md',
    ...LANGUAGES.flatMap(({ folder }) => files.map((file) => join(folder, file))),
  ];
  const dead: string[] = [];
  // oxlint-disable-next-line no-restricted-syntax -- ファイルを順に読む
  for (const page of all) {
    const text = withoutCode(await readFile(join(DOCS, page), 'utf8'));
    // このリポジトリを指すアドレスも、手元のファイルで確かめる
    // oxlint-disable-next-line no-restricted-syntax -- 同上
    for (const [, to = ''] of text.matchAll(/okeru\/(?:blob|tree)\/main\/([^)]+)\)/gu)) {
      if (!(await stat(join(DOCS, '..', to)).catch(() => undefined))) dead.push(`${page}: ${to}`);
    }
    // oxlint-disable-next-line no-restricted-syntax -- 同上
    for (const [, to = ''] of text.matchAll(/\]\((?!https?:)([^)]+)\)/gu)) {
      const [path = '', anchor] = to.split('#');
      const target = path === '' ? join(DOCS, page) : join(DOCS, dirname(page), path);
      const found = await readFile(target, 'utf8').catch(() => undefined);
      if (found === undefined || (anchor !== undefined && !anchorsIn(found).has(anchor))) {
        dead.push(`${relative(DOCS, page)}: ${to}`);
      }
    }
  }
  expect(dead).toEqual([]);
});

describe('書いてある設定が、本当にある', () => {
  test('コマンドの設定', async () => {
    const help = await readFile(join(DOCS, '../src/cli.ts'), 'utf8');
    // oxlint-disable-next-line no-restricted-syntax -- ファイルを順に読む
    for (const file of ['../README.md', ...files.map((name) => join('guide', name))]) {
      const text = await readFile(join(DOCS, file), 'utf8');
      const used = Array.from(
        text.matchAll(/`[^`\n]*?(--[a-z-]+)[^`\n]*`/gu),
        ([, name = '']) => name,
      );
      used.forEach((name) => {
        expect(help).toContain(`  ${name} `);
      });
    }
  });

  test('manifest は、そのまま置いて警告なしで仕上がる', async () => {
    let tried = 0;
    // oxlint-disable-next-line no-restricted-syntax -- ファイルを順に読む
    for (const file of files) {
      // oxlint-disable-next-line no-restricted-syntax -- 同上
      for (const { code, language } of codeIn(await read('guide', file))) {
        const value: unknown = language === 'json' ? JSON.parse(code) : undefined;
        if (typeof value !== 'object' || value === null || !('name' in value)) continue;
        tried += 1;
        const folder = await mkdtemp(join(tmpdir(), 'okeru-guide-'));
        await writeFile(join(folder, 'icon.png'), png(1024));
        await writeFile(join(folder, 'app.js'), "'okeru:build'; 'okeru:received'");
        await writeFile(join(folder, 'index.html'), '<html><head></head><body></body></html>');
        const { warnings } = await finish(folder, { manifest: value as Manifest, root: folder });
        await rm(folder, { recursive: true });
        expect(warnings).toEqual([]);
      }
    }
    expect(tried).toBeGreaterThan(1);
  });
});
