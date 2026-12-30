/** アイコンの元の絵を、どこから取り、どう配るか */
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import type { Manifest } from '../../core/src/app/manifest';
import { png } from '../e2e/site';
import { finish, type FinishOptions } from '../src/finish';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((folder) => rm(folder, { recursive: true })));
});

/** プロジェクトのフォルダと、その中のビルド後のフォルダ dist */
async function project(files: Record<string, string | Uint8Array>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'okeru-picture-'));
  made.push(root);
  await Promise.all(
    Object.entries(files).map(async ([name, body]) => {
      await mkdir(dirname(join(root, name)), { recursive: true });
      await writeFile(join(root, name), body);
    }),
  );
  return root;
}
const run = (root: string, options: FinishOptions = {}): ReturnType<typeof finish> =>
  finish(join(root, 'dist'), { root, ...options });
async function iconsIn(root: string): Promise<string[]> {
  const text = await readFile(join(root, 'dist/manifest.webmanifest'), 'utf8');
  const { icons = [] } = JSON.parse(text) as Manifest;
  return icons.map(({ src }) => src);
}

/** png(512) とは別の絵 */
const OTHER = png(1024);
const page = '<!doctype html><html><head><title>A</title></head><body></body></html>';

describe('元の絵の置き場所', () => {
  test('public でも static でも、ビルドが写した先でも見つける', async () => {
    await Promise.all(
      ['public', 'static', 'dist'].map(async (folder) => {
        const root = await project({ [`${folder}/icon.png`]: png(512), 'dist/index.html': page });
        const { warnings } = await run(root);
        expect(warnings).toEqual([expect.stringContaining('the app is called') as string]);
        expect(await iconsIn(root)).toHaveLength(3);
      }),
    );
  });

  test('package.json の横の絵は、前と同じように先に使い、新しい置き場所を知らせる', async () => {
    const files = { 'icon.png': OTHER, 'public/icon.png': png(512) };
    const root = await project({ ...files, 'dist/index.html': page });
    const { warnings } = await run(root, { manifest: { name: 'x' } });
    expect(warnings).toEqual([expect.stringContaining('icon.png beside package.json') as string]);
    const alone = await project({ 'icon.png': files['icon.png'], 'dist/index.html': page });
    await run(alone, { manifest: { name: 'x' } });
    expect(await iconsIn(root)).toEqual(await iconsIn(alone));
    // 名前で指したら、もう言わない
    const { warnings: named } = await run(root, { manifest: { name: 'x' }, icon: 'icon.png' });
    expect(named).toEqual([]);
  });

  test('元の絵は、アプリが使っていなければ、全員には配らない', async () => {
    const ofPicture = async (files: Record<string, string>): Promise<unknown> => {
      const picture = OTHER;
      const both = { 'public/icon.png': picture, 'dist/icon.png': picture };
      const root = await project({ ...both, 'dist/index.html': page, ...files });
      const { warnings } = await run(root, { manifest: { name: 'x' } });
      expect(warnings).toEqual([]);
      const worker = await readFile(join(root, 'dist/sw.js'), 'utf8');
      const build = /^const BUILD = (.+);$/mu.exec(worker)?.[1] ?? '';
      const { files: kept } = JSON.parse(build) as { files: { path: string; later?: true }[] };
      return kept.find(({ path }) => path === './icon.png')?.later;
    };
    expect(await ofPicture({})).toBe(true);
    expect(await ofPicture({ 'dist/a.css': 'a{background:url(apple-touch-icon.png)}' })).toBe(true);
    expect(await ofPicture({ 'dist/a.js': 'img.src="/icon.png"' })).toBeUndefined();
  });
});
