/** AI が読む Markdown と llms.txt（site/llms.ts）が、単体で渡されても、どのパッケージのどのページか分かり、リンクが切れないこと */
import { expect, test } from 'bun:test';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { codeIn } from '../packages/pwa/e2e/guide';
import { packageLlms, pageMarkdown, rootLlms, writeLlms } from '../site/llms';
import { SITE } from '../site/meta';
import { addressOf, DOCS, HOMES, LANGUAGES, PAGES } from '../site/pages';

const page = (file: string, text: string): string =>
  pageMarkdown({ file, name: 'pwa', version: '1.2.3', text });

test('頭に、題名・パッケージ・版・URL を書く', () => {
  expect(page('ja/pwa/frameworks/index.md', '# フレームワーク\n\n本文\n')).toBe(
    `---\ntitle: "フレームワーク"\npackage: "@okeru/pwa"\nversion: "1.2.3"\nurl: ${SITE}ja/pwa/frameworks/\n---\n\n# フレームワーク\n\n本文\n`,
  );
});

test.each([
  ['updates.md', `${SITE}ja/pwa/updates.md`],
  ['frameworks/index.md#react', `${SITE}ja/pwa/frameworks/index.md#react`],
  ['#same-page', `${SITE}ja/pwa/offline.md#same-page`],
  // トップページの Markdown は無い
  ['../webview/index.md', `${SITE}ja/webview/`],
  [
    '../../images/window.png',
    'https://raw.githubusercontent.com/aozame-io/okeru/main/docs/images/window.png',
  ],
  ['https://example.com/a.md', 'https://example.com/a.md'],
])('リンク %s は、絶対 URL にする', (from, to) => {
  expect(page('ja/pwa/offline.md', `# 題\n\n[a](${from})\n`)).toContain(`[a](${to})`);
});

test('コードの中は変えない', () => {
  const code = '```md\n[a](b.md)\n```';
  expect(page('pwa/offline.md', `# T\n\n${code}\n\n[a](updates.md)\n`)).toContain(code);
});

test('llms.txt は、入口がパッケージごとの一覧を、一覧がそのパッケージのページだけを指す', () => {
  const [english, japanese] = LANGUAGES;
  expect(rootLlms(english)).toContain(`(${SITE}pwa/llms.txt)`);
  expect(rootLlms(japanese)).toContain(`(${SITE}ja/webview/llms.txt)`);
  const list = packageLlms(japanese, 'webview', '1.2.3');
  expect(list).toStartWith('# @okeru/webview\n');
  expect(list).toContain('@okeru/webview 1.2.3');
  expect(list).not.toContain('ja/pwa/');
});

test('どのページの Markdown もあり、コードは原文のまま、サイトへのリンクは切れていない', async () => {
  const out = await mkdtemp(join(tmpdir(), 'okeru-llms-'));
  try {
    await writeLlms(out, { pwa: '1.2.3', webview: '1.2.3' });
    const names = await readdir(out, { recursive: true });
    const written = names.filter((name) => name.endsWith('.md'));
    expect(written).toHaveLength((PAGES.length - HOMES.length) * LANGUAGES.length);
    const lists = names.filter((name) => name.endsWith('llms.txt'));
    expect(lists).toHaveLength(LANGUAGES.length * 3);

    const homes = new Set(LANGUAGES.flatMap(({ at }) => HOMES.map((home) => at + addressOf(home))));
    const dead = await Promise.all(
      [...written, ...lists].map(async (name) => {
        const text = await Bun.file(join(out, name)).text();
        if (name.endsWith('.md')) {
          const source = await Bun.file(join(DOCS, name)).text();
          expect(codeIn(text)).toEqual(codeIn(source));
        }
        const links = Array.from(text.matchAll(/\]\(([^)\s]+)\)/gu), ([, to = '']) => to)
          .filter((to) => to.startsWith(SITE) && !to.startsWith(`${SITE}demo/`))
          .map((to) => to.slice(SITE.length).replace(/#.*$/u, ''))
          .filter((to) => !homes.has(`/${to}`));
        const found = await Promise.all(
          links.map((to) =>
            stat(join(out, to)).then(
              (file) => file.isFile(),
              () => false,
            ),
          ),
        );
        return links.filter((_, i) => found[i] !== true).map((to) => `${name}: ${to}`);
      }),
    );
    expect(dead.flat()).toEqual([]);
  } finally {
    await rm(out, { recursive: true });
  }
});
