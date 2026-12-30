/** ほかのライブラリで作った古いアプリと、それを okeru に替えたアプリ。moving.spec.ts と movingNext.spec.ts が使う */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { cleanupSource } from '../src/build/cleanup';
import type { App } from './apps';
import { codeIn } from './guide';

const BUN = process.execPath;
const bin = (name: string): string[] => [BUN, '--bun', 'x', '--no-install', name];

/** ガイドに載せた、古いキャッシュを消すコード */
async function dropping(): Promise<string> {
  const text = await readFile(join(import.meta.dir, '../../../docs/pwa/moving.md'), 'utf8');
  const found = codeIn(text).find(({ code }) => code.includes('dropOldCaches'));
  if (found === undefined) throw new Error('the guide has no code that drops the old caches');
  return new Bun.Transpiler({ loader: 'ts' }).transformSync(found.code);
}
const guide = await dropping();

const vite = (name: string, env: Record<string, string>, files: App['files'] = {}): App => ({
  name: `moving vite ${name}`,
  from: 'moving-vite',
  assets: 'public',
  icon: true,
  build: [[...bin('vite'), 'build']],
  env,
  files: { ...files, 'guide.js': guide },
});

/** vite-plugin-pwa から。`cleanup` は、古い名前の所に片づけ用のワーカーを置くもの */
export const fromVite: { name: string; old: App; now: App; at?: string; cleanup?: true }[] = [
  { name: 'sw.js のまま', old: vite('old', { OLD: '1' }), now: vite('new', {}) },
  {
    name: '変えてあった名前のまま',
    old: vite('old named', { OLD: '1', WORKER: 'service-worker.js' }),
    now: vite('new named', { WORKER: 'service-worker.js' }),
  },
  {
    name: 'scope が違うので、別の名前と古い名前の片づけ',
    old: vite('old scope', { OLD: '1', SCOPE: '/app/' }),
    now: vite('new cleanup', { WORKER: 'okeru-sw.js' }, { 'public/sw.js': cleanupSource }),
    at: 'app/',
    cleanup: true,
  },
];

const next: App = {
  name: 'moving next new',
  from: 'moving-next',
  assets: 'public',
  build: [
    [...bin('next'), 'build'],
    [BUN, 'node_modules/@okeru/pwa/dist/cli.js'],
  ],
  server: [BUN, '--bun', 'node_modules/next/dist/bin/next', 'start'],
  offline: true,
  files: { 'app/guide.js': guide },
};
export const fromNext: { old: App; now: App } = {
  old: {
    ...next,
    name: 'moving next old',
    build: [[...bin('next'), 'build', '--webpack']],
    env: { OLD: '1' },
  },
  now: next,
};
