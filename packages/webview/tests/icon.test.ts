/** What the icon of the app is made of, with a window that is only a file. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Manifest } from '../../core/src/app/manifest';
import { readPng } from '../../core/src/picture/png';
import { finish } from '../../pwa/src/finish';
import type { pack as Pack, PackOptions } from '../src/index';
import { packIn } from './onlyPack';

const isMac = process.platform === 'darwin';
let folder = '';
let pack: typeof Pack;
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'okeru-icon-'));
  pack = await packIn(join(folder, 'package'));
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

async function app(name: string, manifest: object): Promise<PackOptions> {
  const page = join(folder, name, 'page');
  await Promise.all([
    Bun.write(join(page, 'index.html'), 'start'),
    Bun.write(join(page, 'icons/large.png'), 'large'),
    Bun.write(join(page, 'manifest.webmanifest'), JSON.stringify(manifest)),
  ]);
  return {
    page,
    outdir: join(folder, name, 'out'),
    id: 'io.example.app',
    root: join(folder, name),
  };
}

test.skipIf(isMac)(
  'the icon can be of any kind, and each size is drawn from the finest one',
  async () => {
    // A line of one dot in 128x128. In a smaller copy of a larger picture it would lie on two
    const line = '<path fill="#f00" d="M64 0h1v128h-1z"/>';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${line}</svg>`;
    const lineOf = async (options: PackOptions): Promise<(number | undefined)[]> => {
      await pack(options);
      const { width, dots } = readPng(await Bun.file(join(options.outdir, 'icon.png')).bytes());
      return width === 128 ? [63, 64, 65].map((x) => dots[x * 4 + 3]) : [];
    };
    const sharp = [0, 255, 0];

    // In the manifest, before a PNG of any size
    const icons = [{ src: 'icons/large.png', sizes: '512x512' }, { src: 'icons/a.svg' }];
    const named = await app('svg', { name: 'Svg', icons });
    await Bun.write(join(named.page, 'icons/a.svg'), svg);
    expect(await lineOf(named)).toEqual(sharp);
    expect(await Bun.file(join(named.outdir, 'okeru.json')).json()).toMatchObject({
      icon: expect.stringMatching(/^icon-512\.\w+\.png$/u) as string,
    });

    // One that okeru made of a picture that is still there
    const made = await app('made', { name: 'Made' });
    const { root = '' } = made;
    await Bun.write(join(root, 'public/icon.svg'), svg);
    await finish(made.page, { root });
    const { icons: written = [] } = (await Bun.file(
      join(made.page, 'manifest.webmanifest'),
    ).json()) as Manifest;
    expect(written).toHaveLength(3);
    expect(await lineOf(made)).toEqual(sharp);
    // Another picture is not the one that the icon was made of
    await Bun.write(
      join(root, 'public/icon.svg'),
      svg.replace('#f00', '#00f').replace('M64', 'M9'),
    );
    expect(await lineOf(made)).not.toEqual([0, 0, 0]);

    // Without a manifest, and where the finest cannot be drawn
    const webp = Bun.file(join(import.meta.dir, '../../core/tests/pictures/half.webp'));
    const plain = await app('webp', {
      name: 'Webp',
      icons: [{ src: 'broken.svg' }, { src: 'a.webp' }],
    });
    await Bun.write(join(plain.page, 'icon.webp'), webp);
    expect(await lineOf(plain)).toEqual([255, 255, 255]);
  },
);
