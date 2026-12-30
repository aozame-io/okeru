/** ガイド（docs/ の、パッケージごとのフォルダと、docs/ja の訳）が、中身とも訳とも食い違わないこと。コードの型は packages/pwa/e2e/install.test.ts が見る */
import { describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import type { Manifest } from '../packages/core/src/app/manifest';
import { codeIn } from '../packages/pwa/e2e/guide';
import { png } from '../packages/pwa/e2e/site';
import { finish } from '../packages/pwa/src/finish';
import { NAMES } from '../site/locales';
import { CATALOG_DIR, DEMO_DIR } from '../site/meta';
import { MOVED } from '../site/moved';
import { addressOf, DOCS, HOMES, LANGUAGES, listed, slugify } from '../site/pages';

const read = (folder: string, page: string): Promise<string> =>
  readFile(join(DOCS, folder, page), 'utf8');
const contents = await listed();
const files = [...HOMES, ...contents.map(({ file }) => file)];
const addresses = new Set(files.map(addressOf));

LANGUAGES.forEach(({ code, folder }) => {
  test(`${code ?? 'en'}: 目次（README.md）に全部のページが、題名のとおりにある`, async () => {
    const there = await Promise.all(
      NAMES.map(async (guide) => {
        const names = await readdir(join(DOCS, folder, guide), { recursive: true });
        return names
          .filter((name) => name.endsWith('.md') && name !== 'README.md')
          .map((name) => `${guide}/${name}`);
      }),
    );
    expect(there.flat().toSorted()).toEqual(files.toSorted());
    const own = await listed(code);
    // 前と次のページは目次の順なので、言語で順番が違わないことも見る
    expect(own.map(({ file }) => file)).toEqual(contents.map(({ file }) => file));
    const titles = await Promise.all(
      own.map(async ({ file }) => /^# (.+)$/mu.exec(await read(folder, file))?.[1]),
    );
    expect(own.map(({ text }) => text)).toEqual(titles.map((title = '') => title));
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

test.each(['index.md', ...HOMES])(
  '%s: 行き先が、どちらの言語も同じで、ページがある',
  async (home) => {
    const [english = [], japanese = []] = await Promise.all(
      [home, `ja/${home}`].map(async (file) => {
        const text = await readFile(join(DOCS, file), 'utf8');
        return Array.from(text.matchAll(/^ +link: (.+)$/gmu), ([, link = '']) => link);
      }),
    );
    expect(japanese.map((link) => link.replace(/^\/ja\//u, '/'))).toEqual(english);
    const pages = english.filter((link) => link !== `/${DEMO_DIR}/` && link !== `/${CATALOG_DIR}/`);
    expect(pages.filter((link) => !addresses.has(link.slice(1)))).toEqual([]);
    expect(japanese.filter((link) => link.startsWith('/ja/'))).toHaveLength(pages.length);
  },
);

test('前のアドレスから送る先に、ページがある', () => {
  expect(Object.values(MOVED).filter((to) => !addresses.has(to))).toEqual([]);
});

const withoutCode = (text: string): string => text.replaceAll(/^[> ]*```.*?^[> ]*```$/gmsu, '');
const anchorsIn = (text: string): Set<string> =>
  new Set(Array.from(withoutCode(text).matchAll(/^#+ (.+)$/gmu), ([, name = '']) => slugify(name)));

test('リンクの先のファイルと見出しがある', async () => {
  const all = [
    '../README.md',
    '../packages/pwa/README.md',
    '../packages/webview/README.md',
    '../packages/mobile/README.md',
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
    // サイトを指すアドレスは、目次にあるページで確かめる
    const onSite = Array.from(
      text.matchAll(/\(https:\/\/aozame-io\.github\.io\/okeru\/(?:ja\/)?([^)#]*)[^)]*\)/gu),
      ([, to = '']) =>
        to.startsWith(`${DEMO_DIR}/`) || to === `${CATALOG_DIR}/` || addresses.has(to)
          ? []
          : [`${page}: ${to}`],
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
    return [...found, ...onSite].flat();
  });
  const dead = await Promise.all(looked);
  expect(dead.flat()).toEqual([]);
});

describe('書いてある設定が、本当にある', () => {
  test('コマンドの設定', async () => {
    const commands = await Promise.all(
      ['pwa/src/cli.ts', 'webview/src/cliTexts.ts', 'mobile/src/cli.ts'].map((file) =>
        readFile(join(DOCS, '../packages', file), 'utf8'),
      ),
    );
    const help = commands.join('\n');
    const texts = await Promise.all(
      [...NAMES.map((name) => `../packages/${name}/README.md`), ...files].map((file) =>
        readFile(join(DOCS, file), 'utf8'),
      ),
    );
    texts.forEach((text) => {
      const used = Array.from(
        // `vite build --mode` は Vite の設定で、`--titlebar-area-x` などは CSS の変数
        text.matchAll(/`(?!vite )[^`\n]*?(--(?!app-region|titlebar-)[a-z-]+)[^`\n]*`/gu),
        ([, name = '']) => name,
      );
      used.forEach((name) => {
        expect(help).toMatch(new RegExp(`^ {2}(?:--help, )?${name}[ ,\`]`, 'mu'));
      });
    });
  });

  test('manifest は、そのまま置いて警告なしで仕上がる', async () => {
    // 窓の manifest は、窓が読むものだけを書いた短い形
    const ofPwa = files.filter((file) => file.startsWith('pwa/'));
    const pages = await Promise.all(ofPwa.map((file) => read('', file)));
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
