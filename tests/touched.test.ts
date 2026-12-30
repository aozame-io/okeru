import { expect, test } from 'bun:test';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

import { needed } from '../scripts/touched';

const ROOT = resolve(import.meta.dir, '..');
const mise = await Bun.file(resolve(ROOT, 'mise.toml')).text();
const same = { before: mise, now: mise };

test('変えた所に関わる試験だけが要る', () => {
  const both = { web: true, rust: true };
  const none = { web: false, rust: false };
  expect(needed(['docs/webview/README.md', 'README.md'], same)).toEqual(none);
  expect(needed(['packages/webview/src/page/tabs.ts'], same)).toEqual(none);
  expect(needed(['packages/webview/host/src/main.rs'], same)).toEqual({ web: false, rust: true });
  expect(needed(['examples/photo/Cargo.toml'], same)).toEqual({ web: false, rust: true });
  expect(needed(['docs/README.md', 'packages/pwa/src/page.ts'], same)).toEqual({
    web: true,
    rust: false,
  });
  expect(needed(['.github/workflows/window.yml'], same)).toEqual(none);
  expect(needed(['.github/workflows/ci.yml'], same)).toEqual(both);
  expect(needed(['bun.lock'], same)).toEqual(both);
});

test('知らないファイルが 1 つでもあれば、ブラウザの試験をする', () => {
  expect(needed(['docs/README.md', 'new/thing.ts'], same).web).toBe(true);
  expect(needed(['.npmrc'], same).web).toBe(true);
});

test('mise.toml は、窓のタスクだけが変わったなら、ブラウザの試験は要らない', () => {
  const web = (now: string) => needed(['mise.toml'], { before: mise, now }).web;
  const task =
    '\n[tasks."test:new"]\ndepends = ["build:webview"]\nrun = "bun packages/webview/tests/new.ts"\n';
  expect(web(`${mise}${task}`)).toBe(false);
  expect(web(`${mise}\n[tasks.other]\nrun = "bun other.ts"\n`)).toBe(true);
  expect(web(mise.replace(/^bun = .*$/mu, 'bun = "0.0.1"'))).toBe(true);
  expect(web(mise.replace('experimental = true', 'experimental = false'))).toBe(true);
});

/** packages/pwa から、import をたどって届くファイル */
async function reached(files: string[], seen = new Set<string>()): Promise<string[]> {
  const fresh = files.filter((file) => !seen.has(file));
  if (fresh.length === 0) return [...seen];
  fresh.forEach((file) => {
    seen.add(file);
  });
  const next = await Promise.all(
    fresh.map(async (file) => {
      const text = await Bun.file(file).text();
      // 型だけの import は scanImports に出てこないので、文字でも探す
      const paths = [...text.matchAll(/from '(?<path>\.[^']+)'/gu)].map(
        ({ groups }) => groups?.['path'] ?? '',
      );
      return Promise.all(paths.map((path) => Bun.resolve(path, dirname(file)).catch(() => '')));
    }),
  );
  return reached(
    next.flat().filter((path) => path.endsWith('.ts')),
    seen,
  );
}

test('packages/pwa が取り込むほかのパッケージのファイルを変えたら、ブラウザの試験をする', async () => {
  const listed = await Bun.$`git ls-files 'packages/pwa/*.ts'`.cwd(ROOT).text();
  const own = listed
    .split('\n')
    .filter((path) => /^packages\/pwa\/(?:src\/.*|[^/]+)\.ts$/u.test(path))
    .map((path) => resolve(ROOT, path));
  const all = await reached(own);
  const files = all.map((file) => relative(ROOT, file));
  const others = files.filter((file) => !file.startsWith('packages/pwa/'));
  expect(others).toContain('packages/webview/src/model/options.ts');
  expect(others.filter((file) => !needed([file], same).web)).toEqual([]);
});

test('依存もビルドも無いクローンで、窓に関わる所を比べられる', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-touched-'));
  await Bun.$`git clone --quiet --shared ${ROOT} ${folder}`.quiet();
  await cp(join(ROOT, 'scripts'), join(folder, 'scripts'), { recursive: true });
  const env = { ...process.env, GITHUB_OUTPUT: join(folder, 'said.txt') };
  const said = await Bun.$`bun scripts/window.ts compare HEAD`.cwd(folder).env(env).text();
  await rm(folder, { recursive: true });
  expect(said).toContain('tested=true');
});
