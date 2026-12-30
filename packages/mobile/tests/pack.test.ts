/** What `pack` writes. The apps are built and opened in device.ts. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readPng } from '../../core/src/picture/png';
import { square } from '../../core/tests/square';
import { chosenOf } from '../src/apple';
import { mobileConfigIn } from '../src/configFile';
import type { pack as Pack, PackOptions } from '../src/index';
import { readyIn } from '../src/open';

const id = 'io.example.my-app';
const NATIVE = join(import.meta.dir, '../native');
let folder = '';
let pack: typeof Pack;

async function app(name: string, manifest: object = {}): Promise<PackOptions> {
  const page = join(folder, name, 'page');
  await Promise.all([
    Bun.write(join(page, 'index.html'), '<!doctype html><head><title>a</title></head>'),
    Bun.write(join(page, '_app/a.js'), 'code'),
    Bun.write(join(page, '_app/a.js.gz'), 'packed'),
    Bun.write(join(page, 'only.gz'), 'a file of the app'),
    Bun.write(join(page, 'icon.png'), square(64)),
    Bun.write(
      join(page, 'manifest.webmanifest'),
      JSON.stringify({ name: 'My app', icons: [{ src: 'icon.png', sizes: '64x64' }], ...manifest }),
    ),
  ]);
  return { page, outdir: join(folder, name, 'out'), id };
}

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'okeru-mobile-'));
  const own = join(folder, 'package');
  await Bun.build({
    entrypoints: [join(import.meta.dir, '../src/index.ts')],
    target: 'node',
    outdir: own,
  });
  await Bun.write(join(own, 'page.js'), 'added');
  await Bun.$`cp -R ${NATIVE} ${join(own, 'native')}`;
  ({ pack } = (await import(join(own, 'index.js'))) as { pack: typeof Pack });
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe('pack', () => {
  test('the icon can be an SVG, which is drawn as large as Apple wants it', async () => {
    const options = await app('svg', { icons: [{ src: 'a.svg' }] });
    const line = '<path fill="#f00" d="M512 0h1v1024h-1z"/><path d="M0 0h1024v9H0z"/>';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${line}</svg>`;
    await Bun.write(join(options.page, 'a.svg'), svg);
    await pack({ ...options, icon: join(options.page, 'a.svg') });
    await pack(options);
    // The page has an icon.png of its own
    const names = await Array.fromAsync(
      new Bun.Glob('ios/**/AppIcon.appiconset/icon.png').scan({ cwd: options.outdir }),
    );
    expect(names).toHaveLength(1);
    const icon = readPng(await Bun.file(join(options.outdir, names[0] ?? '')).bytes());
    expect(icon.width).toBe(1024);
  });

  test('writes a project for Apple and one for Android, with the page in both', async () => {
    const options = await app('both', { background_color: '#102030', lang: 'ja' });
    const made = await pack({ ...options, version: '1.2.3' });
    const { outdir } = options;
    expect(made).toEqual({
      ios: join(outdir, 'ios/App.xcodeproj'),
      android: join(outdir, 'android'),
    });
    const [apple, android] = [join(outdir, 'ios/App'), join(outdir, 'android/app/src/main/assets')];
    const names = await readdir(apple);
    expect(names.toSorted()).toEqual([
      'App.swift',
      'Assets.xcassets',
      'Info.plist',
      'PageController.swift',
      'PageFiles.swift',
      'okeru.json',
      'page',
      'page.js',
    ]);
    // What a server would send packed is of no use, but a file of the app that only looks like it is
    const both = [apple, android].map(async (one) => {
      const inPage = await readdir(join(one, 'page'), { recursive: true });
      return inPage.filter((name) => /\.(?:js|gz)$/u.test(name)).toSorted();
    });
    expect(await Promise.all(both)).toEqual([
      ['_app/a.js', 'only.gz'],
      ['_app/a.js', 'only.gz'],
    ]);
    // iOS has its own way to run a script first
    const [plain, changed] = await Promise.all(
      [apple, android].map((one) => Bun.file(join(one, 'page/index.html')).text()),
    );
    expect(plain).not.toContain('~okeru');
    expect(changed).toBe(
      '<!doctype html><head><script src="/~okeru/page.js"></script><title>a</title></head>',
    );
    const gradle = await Bun.file(join(outdir, 'android/app/build.gradle.kts')).text();
    expect(gradle).toContain('applicationId = "io.example.my_app"');
    expect(gradle).toContain('versionCode = 1002003\n        versionName = "1.2.3"');
  });

  test('makes only what is asked for, and makes it anew', async () => {
    const options = await app('one');
    expect(await pack({ ...options, devices: ['android'] })).toEqual({
      android: join(options.outdir, 'android'),
    });
    expect(await pack({ ...options, devices: ['ipad'] })).toEqual({
      ios: join(options.outdir, 'ios/App.xcodeproj'),
    });
    const left = await readdir(options.outdir);
    expect(left.toSorted()).toEqual(['ios', 'okeru.json']);
  });

  test('leaves a folder of somebody else alone', async () => {
    const options = await app('else');
    await Bun.write(join(options.outdir, 'mine.txt'), 'mine');
    await expect(pack(options)).rejects.toThrow('has other things in it');
    expect(await readdir(options.outdir)).toEqual(['mine.txt']);
  });

  test('says what is wrong before it writes anything', async () => {
    const options = await app('wrong');
    const wrong: [object, string][] = [
      [{ id: 'io.example.2app' }, 'Android does not take the id io.example.2app'],
      [{ version: '1.2.3.4' }, 'the stores do not take the version 1.2.3.4'],
      [{ version: '9999.0.0' }, 'too high'],
      [{ team: 'me' }, 'team'],
      [{ devices: [] }, 'devices'],
      [{ allow: { tray: '' } }, 'allow'],
    ];
    const tried = wrong.map(async ([one, why]) => {
      await expect(pack({ ...options, ...one })).rejects.toThrow(why);
    });
    await Promise.all(tried);
    expect(await Bun.file(join(options.outdir, 'okeru.json')).exists()).toBe(false);
    const bare = await app('bare', { icons: [] });
    await expect(pack(bare)).rejects.toThrow('the app has no icon');
  });
});

test('the paths in okeru.config.ts are counted from its folder', async () => {
  const at = join(folder, 'config');
  await mkdir(at);
  expect(await mobileConfigIn(at)).toEqual({});
  await Bun.write(
    join(at, 'okeru.config.mjs'),
    `export default { webview: 1, mobile: { page: 'dist', id: 'io.example.app', devices: ['ipad'] } };`,
  );
  expect(await mobileConfigIn(at)).toEqual({
    page: join(at, 'dist'),
    id: 'io.example.app',
    devices: ['ipad'],
  });
});

test('a simulator that is open is taken first, and then the newest', () => {
  const all = [
    { udid: 'a', name: 'iPhone 16', state: 'Shutdown', isAvailable: true },
    { udid: 'b', name: 'iPad mini', state: 'Booted', isAvailable: true },
    { udid: 'c', name: 'iPhone 17', state: 'Shutdown', isAvailable: true },
  ] as unknown as Parameters<typeof chosenOf>[0];
  expect(chosenOf(all, 'iphone', undefined)).toMatchObject({ udid: 'c' });
  expect(chosenOf(all, 'ipad', undefined)).toMatchObject({ udid: 'b' });
  expect(chosenOf(all, 'iphone', 'iPhone 16')).toMatchObject({ udid: 'a' });
  expect(chosenOf(all, 'iphone', 'iPhone 1')).toBeUndefined();
});

test('only phones that are ready are taken', () => {
  const listed =
    'List of devices attached\nemulator-5554\tdevice\nA1\tunauthorized\nB2\toffline\nC3\tdevice\n';
  expect(readyIn(listed)).toEqual(['emulator-5554', 'C3']);
});

test('the Gradle that is packed is the one that Gradle has published', async () => {
  // https://services.gradle.org/distributions/gradle-9.9.4-wrapper.jar.sha256
  const jar = await Bun.file(join(NATIVE, 'android/gradle/wrapper/gradle-wrapper.jar')).bytes();
  expect(createHash('sha256').update(jar).digest('hex')).toBe(
    '621008afc4f5d59357fcf06ffa644dd5aade5e091bdc363742710445f73cdaf8',
  );
});
