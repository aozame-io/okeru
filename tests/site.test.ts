/** 組み立てたサイト（@najimu/docs と site/）に、okeru が頼りにしているものがあること。切れたリンクは、組み立てが見る */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { codeIn } from '../packages/pwa/e2e/guide';
import { buildSite } from '../site/build';
import { NAMES } from '../site/locales';
import { SITE } from '../site/meta';
import { MOVED } from '../site/moved';
import { DOCS, HOMES, LANGUAGES, listed } from '../site/pages';

/** 動画のあるトップページ */
const FILMED = HOMES.filter((home) => home !== 'mobile/index.md');
let out = '';
let names: ReadonlySet<string> = new Set();
const read = (file: string): Promise<string> => readFile(join(out, file), 'utf8');

beforeAll(async () => {
  out = await buildSite(await mkdtemp(join(tmpdir(), 'okeru-site-')));
  names = new Set(await readdir(out, { recursive: true }));
}, 60_000);
afterAll(() => rm(out, { recursive: true }));

test('前のアドレスが、どちらの言語にもある', () => {
  const moved = LANGUAGES.flatMap(({ folder }) =>
    Object.keys(MOVED).map((page) => `${folder}${page}.html`),
  );
  expect([...moved, 'features.html'].filter((file) => !names.has(file))).toEqual([]);
});

test('どのページにも Markdown があり、頭にパッケージの名前と版があり、コードは原文のまま', async () => {
  const pages = await listed();
  await Promise.all(
    LANGUAGES.flatMap(({ folder }) =>
      pages.map(async ({ file }) => {
        const [text, source] = await Promise.all([
          read(folder + file),
          readFile(join(DOCS, folder, file), 'utf8'),
        ]);
        expect(text).toMatch(
          new RegExp(
            `^---\ntitle: ".+"\nurl: .+\nguide: "@okeru/${file.split('/')[0] ?? ''}"\nokeru: \\d`,
            'u',
          ),
        );
        expect(codeIn(text)).toEqual(codeIn(source));
      }),
    ),
  );
});

test('Markdown と llms.txt の、サイトへのリンクが切れていない', async () => {
  const files = [...names].filter((name) => /(?:\.md|llms\.txt)$/u.test(name));
  LANGUAGES.forEach(({ folder }) => {
    ['', ...NAMES.map((name) => `${name}/`)].forEach((at) => {
      expect(files).toContain(`${folder}${at}llms.txt`);
    });
  });
  const dead = await Promise.all(
    files.map(async (name) => {
      const text = await read(name);
      return Array.from(text.matchAll(/\]\(([^)\s]+)\)/gu), ([, to = '']) => to)
        .filter((to) => to.startsWith(SITE) && !/^(?:demo|catalog)\//u.test(to.slice(SITE.length)))
        .map((to) => to.slice(SITE.length).replace(/#.*$/u, ''))
        .filter((to) => ![to, `${to}.html`, `${to}index.html`].some((file) => names.has(file)))
        .map((to) => `${name}: ${to}`);
    }),
  );
  expect(dead.flat()).toEqual([]);
});

test('注意書きは箱になる', async () => {
  // 原文の注意書きの数
  const sources = await Promise.all(
    LANGUAGES.flatMap(({ folder }) =>
      NAMES.map((name) =>
        Array.fromAsync(new Bun.Glob(`${folder}${name}/**/*.md`).scan({ cwd: DOCS })),
      ),
    ),
  );
  const texts = await Promise.all(sources.flat().map((file) => readFile(join(DOCS, file), 'utf8')));
  const written = texts.join('\n').match(/^> \[!\w+\]$/gmu)?.length ?? 0;
  expect(written).toBeGreaterThan(0);
  const pages = [...names].filter((name) => /(?:pwa|webview|mobile)\/.*\.html$/u.test(name));
  const htmls = await Promise.all(pages.map(read));
  const html = htmls.join('\n');
  expect(html).not.toContain('[!');
  expect(html.match(/<div class="g-box/gu)).toHaveLength(written);
});

test('トップページに絵がある。動画は、押すまで読まない', async () => {
  await Promise.all(
    LANGUAGES.flatMap(({ folder }) =>
      FILMED.map(async (home) => {
        const html = await read(`${folder}${home.replace(/\.md$/u, '.html')}`);
        const images = Array.from(
          html.matchAll(/src="\/okeru\/(images\/[^"]+)"/gu),
          ([, file = '']) => file,
        );
        expect(images.length).toBeGreaterThan(1);
        expect(images.filter((file) => !names.has(file))).toEqual([]);
        expect(html).not.toContain('<video');
        expect(html).toContain('content="summary_large_image"');
        expect(html).toContain(`property="og:image" content="${SITE}`);
      }),
    ),
  );
  const films = ['', 'ja/'].flatMap((folder) =>
    ['about', 'webview', 'settings', 'webview-settings'].map(
      (film) => `images/${folder}demo/${film}.mp4`,
    ),
  );
  expect(films.filter((film) => !names.has(film))).toEqual([]);
});
