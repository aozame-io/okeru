/** パッケージの間と、動く場所の間の境目。越える import を足すと落ちる。考え方は CLAUDE.md */
import { expect, test } from 'bun:test';
import { dirname, join, relative, resolve } from 'node:path';

import packageJson from '../packages/pwa/package.json';

const ROOT = resolve(import.meta.dir, '..');
const packageOf = (file: string): string =>
  /^packages\/(?<name>[^/]+)\//u.exec(file)?.groups?.['name'] ?? '';

type Link = { from: string; to: string; isType: boolean };

const reader = new Bun.Transpiler({ loader: 'ts' });
const IMPORT =
  /^(?:import|export)\s+(?:type\s+)?(?:\{[^}]*\}|\*(?:\s+as\s+\w+)?|\w+)\s+from\s+'(?<path>[^']+)'/gmu;
/** 相対の import と、ほかから入れた物（`node:fs` など）の名前。`scanImports` は型だけのものを出さないので、文字でも探す */
async function linksIn(file: string): Promise<Link[]> {
  const text = await Bun.file(join(ROOT, file)).text();
  const real = new Set(reader.scanImports(text.replace(/^#!.*/u, '')).map(({ path }) => path));
  const written = Array.from(text.matchAll(IMPORT), ({ groups }) => groups?.['path'] ?? '');
  return Promise.all(
    [...new Set([...real, ...written])].map(async (path) => {
      const place = path.startsWith('.')
        ? await Bun.resolve(path, dirname(join(ROOT, file))).catch(() => path)
        : undefined;
      const to = place === undefined ? path : relative(ROOT, place);
      return { from: file, to, isType: !real.has(path) };
    }),
  );
}

const listed = await Bun.$`git ls-files 'packages/*.ts'`.cwd(ROOT).text();
const files = listed.split('\n').filter((file) => file !== '' && !/\/(?:tests|e2e)\//u.test(file));
const links = await Promise.all(files.map(linksIn));
const all = links.flat();
const said = ({ from, to }: Link): string => `${from} → ${to}`;

/** 使ってよい、ほかのパッケージ */
const MAY: Readonly<Record<string, readonly string[]>> = {
  core: [],
  pwa: ['core', 'config'],
  webview: ['core', 'config'],
  mobile: ['core', 'config'],
  config: ['core'],
};
/** 設定を合わせる所だけは、3 つの設定の型とモデルを読む */
const isOptions = (file: string): boolean =>
  /\/src\/(?:build\/)?(?:model\/)?options\.ts$/u.test(file);
/** 窓の画面は、`@okeru/pwa` の画面の関数を全部含む */
const isPageOfPwa = ({ from, to }: Link): boolean =>
  /^packages\/webview\/src\/(?:inPage|page)(?:\.ts$|\/)/u.test(from) &&
  /^packages\/pwa\/src\/(?:page(?:\.ts$|\/)|push\/message\.ts$)/u.test(to);

test('ほかのパッケージの中を、決めた所のほかは使わない', () => {
  expect(all.length).toBeGreaterThan(500);
  const wrong = all.filter((link) => {
    const [from, to] = [packageOf(link.from), packageOf(link.to)];
    if (to === '' || from === to || MAY[from]?.includes(to) === true) return false;
    return !(from === 'config' && isOptions(link.to)) && !isPageOfPwa(link);
  });
  expect(wrong.map(said)).toEqual([]);
});

/** ブラウザで動く物の入口。pack.ts が、それぞれを 1 つの JavaScript にする */
const IN_BROWSER = [
  'packages/pwa/src/page.ts',
  'packages/pwa/src/worker/worker.ts',
  'packages/pwa/src/worker/dev.ts',
  'packages/pwa/src/worker/beside.ts',
  'packages/pwa/src/page/relayed.ts',
  'packages/webview/src/page.ts',
  'packages/webview/src/inPage.ts',
  'packages/webview/src/inPage/helper.ts',
  'packages/webview/src/test/driver.ts',
  'packages/mobile/src/page.ts',
  'packages/mobile/src/inPage.ts',
];
/** 入口から、型でない import をたどって届く所 */
function reached(from: readonly string[], seen = new Set<string>()): Set<string> {
  const fresh = from.filter((file) => !seen.has(file));
  if (fresh.length === 0) return seen;
  fresh.forEach((file) => {
    seen.add(file);
  });
  return reached(
    all.filter((link) => !link.isType && fresh.includes(link.from)).map(({ to }) => to),
    seen,
  );
}

test('ブラウザで動く所から、Node の物とほかから入れた物に届かない', () => {
  IN_BROWSER.forEach((entry) => {
    expect(files).toContain(entry);
  });
  const wrong = [...reached(IN_BROWSER)].filter((to) => !to.startsWith('packages/'));
  expect(wrong).toEqual([]);
});

/** `packages/pwa/src` の、ビルドの外で動くフォルダと、そこから使ってよいフォルダ。型はどこから取ってもよい */
const RUNS: Readonly<Record<string, readonly string[]>> = {
  page: ['page', 'push', 'shared'],
  worker: ['worker', 'push', 'shared'],
  push: ['push', 'shared'],
  shared: ['shared'],
};
const PWA = /^packages\/pwa\/src\/(?:(?<folder>[^/]+)\/)?[^/]+/u;
const folderOf = (file: string): string => PWA.exec(file)?.groups?.['folder'] ?? '';

test('@okeru/pwa の画面・ワーカー・サーバーは、ビルドのコードを使わない', () => {
  expect(new Set(files.map(folderOf))).toContain('worker');
  const wrong = all.filter((link) => {
    const may = RUNS[folderOf(link.from)];
    return (
      may !== undefined && !link.isType && PWA.test(link.to) && !may.includes(folderOf(link.to))
    );
  });
  expect(wrong.map(said)).toEqual([]);
});

test('packages/pwa/src の直下にあるのは、公開する入口だけ', () => {
  const { exports, bin } = packageJson;
  const shown = [...Object.values(exports), ...Object.values(bin)]
    .map((one) => (typeof one === 'string' ? one : one.default))
    .filter((path) => /^(?:\.\/)?dist\/(?!cleanup-sw)/u.test(path))
    .map((path) =>
      path.replace(/^(?:\.\/)?dist\/(?<name>.+)\.js$/u, 'packages/pwa/src/$<name>.ts'),
    );
  expect(files.filter((file) => /^packages\/pwa\/src\/[^/]+$/u.test(file)).toSorted()).toEqual(
    shown.toSorted(),
  );
});
