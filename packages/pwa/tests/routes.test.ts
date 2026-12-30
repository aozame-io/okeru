/** アドレスごとに出すページと、サービスワーカーが触らないアドレスの設定 */
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { manifest, png } from '../e2e/site';
import { finish, type FinishOptions } from '../src/finish';
import type { Build } from '../src/shared/build';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((folder) => rm(folder, { recursive: true })));
});

const page = '<html><head></head><body></body></html>';
const files = {
  'icon-192.png': png(192),
  'icon-512.png': png(512),
  'index.html': page,
  '404.html': page,
  'manifest.webmanifest': JSON.stringify(manifest),
};
async function folderWith(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-test-'));
  made.push(folder);
  await Promise.all(
    Object.entries(files).map(([name, body]) => writeFile(join(folder, name), body)),
  );
  return folder;
}
async function buildIn(folder: string): Promise<Build> {
  const text = await readFile(join(folder, 'sw.js'), 'utf8');
  return JSON.parse(text.slice('const BUILD = '.length, text.indexOf(';\n'))) as Build;
}
const written = {
  pages: [{ path: '/boards/*', page: './' }],
  offlineAt: [{ path: '/settings/*', page: './' }],
  offline: './',
  ignore: ['/api/*'],
};

describe('pages・offline・ignore', () => {
  test('アドレスごとのページと、触らないアドレスを書き込み、書き間違いは止める', async () => {
    const folder = await folderWith();
    const plain = await finish(folder, { manifest });
    const { id, offline } = await finish(folder, {
      manifest,
      pages: { '/boards/*': 'index.html' },
      offline: { '/settings/*': 'index.html', '/*': 'index.html' },
      ignore: ['/api/*'],
    });
    expect(id).not.toBe(plain.id);
    expect(offline).toBe('index.html');
    expect(await buildIn(folder)).toMatchObject(written);
    const wrong: FinishOptions[] = [
      { pages: { 'boards/*': 'index.html' } },
      { pages: { '/boards/*': 'none.html' } },
      // 残さないページと、ページでないファイル
      { pages: { '/boards/*': '404.html' } },
      { pages: { '/boards/*': 'icon-192.png' } },
      { offline: { '/settings/*': 'none.html' } },
      { offline: { '/*': 'none.html' } },
      { ignore: ['api/*'] },
      { ignore: ['/api/*?x=1'] },
      { ignore: ['https://example.com/*'] },
    ];
    await Promise.all(
      wrong.map((options) => expect(finish(folder, { manifest, ...options })).rejects.toThrow()),
    );
  });

  test('コマンドでも同じことが書ける', async () => {
    const folder = await folderWith();
    const run = (...options: string[]): Promise<number> =>
      Bun.spawn(['bun', join(import.meta.dir, '../src/cli.ts'), folder, ...options], {
        stdout: 'ignore',
        stderr: 'ignore',
      }).exited;
    const offline = ['--offline', '/settings/*=index.html', '--offline', 'index.html'];
    expect(await run(...offline, '--pages', '/boards/*=index.html', '--ignore', '/api/*')).toBe(0);
    expect(await buildIn(folder)).toMatchObject(written);
    expect(await run('--offline', 'index.html', '--offline', '404.html')).toBe(1);
    expect(await run('--pages', '/boards/*')).toBe(1);
  });
});
