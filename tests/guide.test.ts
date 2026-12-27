/** ガイド（docs/guide と docs/ja/guide）が、中身とも訳とも食い違わないこと。コードの型は packages/pwa/e2e/install.test.ts が見る */
import { describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { codeIn } from '../packages/pwa/e2e/guide';
import { png } from '../packages/pwa/e2e/site';
import { finish } from '../packages/pwa/src/finish';
import type { Manifest } from '../packages/pwa/src/manifest';
import { DEMO_DIR } from '../site/meta';
import { DOCS, fileOf, LANGUAGES, PAGES } from '../site/pages';
import { slugify } from '../site/slugify';

const read = (folder: string, page: string): Promise<string> =>
  readFile(join(DOCS, folder, page), 'utf8');
const files = PAGES.map(fileOf);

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

test('トップページの行き先が、どちらの言語も同じで、ページがある', async () => {
  const [english = [], japanese = []] = await Promise.all(
    ['index.md', 'ja/index.md'].map(async (file) => {
      const text = await readFile(join(DOCS, file), 'utf8');
      return Array.from(text.matchAll(/^ +link: (.+)$/gmu), ([, link = '']) => link);
    }),
  );
  expect(japanese.map((link) => link.replace(/^\/ja\//u, '/'))).toEqual(english);
  const pages = english.filter((link) => link !== `/${DEMO_DIR}/`);
  expect(pages.filter((link) => !PAGES.includes(link.slice(1)))).toEqual([]);
  expect(japanese.filter((link) => link.startsWith('/ja/'))).toHaveLength(pages.length);
});

const withoutCode = (text: string): string => text.replaceAll(/^[> ]*```.*?^[> ]*```$/gmsu, '');
const anchorsIn = (text: string): Set<string> =>
  new Set(Array.from(withoutCode(text).matchAll(/^#+ (.+)$/gmu), ([, name = '']) => slugify(name)));

test('リンクの先のファイルと見出しがある', async () => {
  const all = [
    '../README.md',
    '../packages/pwa/README.md',
    ...LANGUAGES.flatMap(({ folder }) => files.map((file) => join(folder, file))),
  ];
  const looked = all.map(async (page) => {
    const text = withoutCode(await readFile(join(DOCS, page), 'utf8'));
    // このリポジトリを指すアドレスも、手元のファイルで確かめる
    const here = Array.from(
      text.matchAll(/okeru\/(?:blob|tree)\/main\/([^)]+)\)/gu),
      async ([, to = '']) => {
        const found = await stat(join(DOCS, '..', to)).catch(() => undefined);
        return found === undefined ? [`${page}: ${to}`] : [];
      },
    );
    const links = Array.from(text.matchAll(/\]\((?!https?:)([^)]+)\)/gu), async ([, to = '']) => {
      const [path = '', anchor] = to.split('#');
      const target = path === '' ? join(DOCS, page) : join(DOCS, dirname(page), path);
      const found = await readFile(target, 'utf8').catch(() => undefined);
      return found === undefined || (anchor !== undefined && !anchorsIn(found).has(anchor))
        ? [`${page}: ${to}`]
        : [];
    });
    const found = await Promise.all([...here, ...links]);
    return found.flat();
  });
  const dead = await Promise.all(looked);
  expect(dead.flat()).toEqual([]);
});

describe('書いてある設定が、本当にある', () => {
  test('コマンドの設定', async () => {
    const commands = await Promise.all(
      ['pwa', 'webview'].map((name) =>
        readFile(join(DOCS, `../packages/${name}/src/cli.ts`), 'utf8'),
      ),
    );
    const help = commands.join('\n');
    const texts = await Promise.all(
      [
        '../packages/pwa/README.md',
        '../packages/webview/README.md',
        ...files.map((name) => join('guide', name)),
      ].map((file) => readFile(join(DOCS, file), 'utf8')),
    );
    texts.forEach((text) => {
      const used = Array.from(
        text.matchAll(/`[^`\n]*?(--[a-z-]+)[^`\n]*`/gu),
        ([, name = '']) => name,
      );
      used.forEach((name) => {
        expect(help).toContain(`  ${name} `);
      });
    });
  });

  test('manifest は、そのまま置いて警告なしで仕上がる', async () => {
    const pages = await Promise.all(files.map((file) => read('guide', file)));
    const written = pages
      .flatMap((page) => codeIn(page))
      .filter(({ language }) => language === 'json')
      .map(({ code }): unknown => JSON.parse(code))
      .filter((value) => typeof value === 'object' && value !== null && 'name' in value);
    const warned = await Promise.all(
      written.map(async (value) => {
        const folder = await mkdtemp(join(tmpdir(), 'okeru-guide-'));
        await writeFile(join(folder, 'icon.png'), png(1024));
        await writeFile(join(folder, 'app.js'), "'okeru:build'; 'okeru:received'");
        await writeFile(join(folder, 'index.html'), '<html><head></head><body></body></html>');
        const { warnings } = await finish(folder, { manifest: value as Manifest, root: folder });
        await rm(folder, { recursive: true });
        return warnings;
      }),
    );
    expect(warned.flat()).toEqual([]);
    expect(written.length).toBeGreaterThan(1);
  });
});
