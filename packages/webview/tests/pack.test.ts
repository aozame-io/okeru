/** What `pack` writes, with a window that is only a file: the real one is tried in window.ts. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { isFine } from '../notices';
import type { pack as Pack, PackOptions } from '../src/index';
import { plistFor } from '../src/macApp';
import { aboutOf } from '../src/model/about';

const isMac = process.platform === 'darwin';
const id = 'io.example.app';
let folder = '';
let pack: typeof Pack;

/** A new web app in a folder of its own. */
async function app(name: string, manifest: object): Promise<PackOptions> {
  const page = join(folder, name, 'page');
  await Promise.all([
    Bun.write(join(page, 'index.html'), 'start'),
    Bun.write(join(page, 'icons/small.png'), 'small'),
    Bun.write(join(page, 'icons/large.png'), 'large'),
    Bun.write(join(page, 'manifest.webmanifest'), JSON.stringify(manifest)),
  ]);
  return { page, outdir: join(folder, name, 'out'), id };
}

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'okeru-pack-'));
  const own = join(folder, 'package');
  await Bun.build({
    entrypoints: [join(import.meta.dir, '../src/index.ts')],
    target: 'node',
    outdir: own,
  });
  const ending = process.platform === 'win32' ? '.exe' : '';
  const names = ['darwin', 'win32-x64', `${process.platform}-${process.arch}`];
  await Promise.all([
    ...names.map((name) => Bun.write(join(own, 'bin', name, `okeru-webview${ending}`), 'window')),
    Bun.write(join(own, 'page.js'), 'added'),
    Bun.write(join(own, 'NOTICES.txt'), 'notices'),
  ]);
  ({ pack } = (await import(join(own, 'index.js'))) as { pack: typeof Pack });
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

test.skipIf(isMac)('the app lies beside its window, with the largest icon', async () => {
  const options = await app('whole', {
    name: 'A / B',
    background_color: '#f0a',
    color_scheme_dark: { background_color: '#111' },
    file_handlers: [{ action: './', accept: { 'text/plain': ['.txt', 'text'] } }],
    shortcuts: [
      { name: '新しいメモ', url: './new?title=A B#"x"' },
      { name: 'Elsewhere', url: 'https://example.com/' },
      { url: './' },
    ],
    icons: [
      { src: './icons/small.png', sizes: '192x192' },
      { src: '/icons/large.png', sizes: '512x512' },
      { src: 'icons/cut.png', sizes: '1024x1024', purpose: 'maskable' },
      { src: 'missing.png', sizes: '2048x2048' },
    ],
  });
  const fileMenu = [{ name: '縮める', url: './small?by=2', files: ['.png', 'jpg'] }];
  const program = await pack({ ...options, fileMenu, clickThrough: true });
  expect(program).toStartWith(join(options.outdir, 'a-b'));
  expect(await Bun.file(program).text()).toBe('window');
  const names = await readdir(options.outdir);
  expect(names.toSorted()).toEqual(
    [
      program.slice(options.outdir.length + 1),
      'NOTICES.txt',
      'icon.png',
      'okeru.json',
      'page',
      'page.js',
    ].toSorted(),
  );
  expect(await Bun.file(join(options.outdir, 'okeru.json')).json()).toEqual({
    id,
    name: 'A / B',
    program: 'a-b',
    version: '0.0.0',
    icon: 'icons/large.png',
    background: [255, 0, 170],
    backgroundDark: [17, 17, 17],
    clickThrough: true,
    allow: [],
    services: [],
    kinds: [{ type: 'text/plain', endings: ['txt', 'text'] }],
    links: [],
    reuses: false,
    shortcuts: [{ name: '新しいメモ', url: '/new?title=A%20B#%22x%22' }],
    fileMenu: [{ name: '縮める', url: '/small?by=2', files: ['png', 'jpg'] }],
  });
});

test.skipIf(isMac)('it takes the place of what it made, and of nothing else', async () => {
  const options = await app('again', { name: '…' });
  const program = await pack(options);
  await Bun.write(join(options.outdir, 'page/old.js'), 'old');
  expect(await pack(options)).toBe(program);
  expect(await Bun.file(join(options.outdir, 'page/old.js')).exists()).toBe(false);
  // Whoever chose Apple silicon, when there was a choice, has it
  const apple = { ...options, mac: 'arm64' };
  expect(await pack(apple)).toBe(program);

  const others = join(folder, 'others');
  await Bun.write(join(others, 'letter.txt'), 'mine');
  await expect(pack({ ...options, outdir: others })).rejects.toThrow('other things');
  expect(await Bun.file(join(others, 'letter.txt')).text()).toBe('mine');
});

test('what cannot be right is said', async () => {
  const options = { ...(await app('wrong', {})), root: join(folder, 'wrong') };
  await mkdir(join(folder, 'empty'));
  await expect(pack(options)).rejects.toThrow('has no name');
  await expect(pack({ ...options, id: '../app' })).rejects.toThrow('io.example.app');
  // Until 0.1.0 there was a choice
  const intel = { ...options, mac: 'x64' };
  await expect(pack(intel)).rejects.toThrow('only on Macs with Apple silicon now');
  const entry = { name: 'Open', url: '/open', files: ['.txt'] };
  const wrong = (part: object): Promise<string> =>
    pack({ ...options, fileMenu: [{ ...entry, ...part }] });
  await expect(wrong({ url: 'https://example.com/' })).rejects.toThrow('no page of the app');
  await expect(wrong({ files: [] })).rejects.toThrow("['.png']");
  await expect(wrong({ files: ['a/b'] })).rejects.toThrow('no file can end in');
  await expect(wrong({ accept: {} })).rejects.toThrow('accept');
  await expect(pack({ ...options, page: join(folder, 'empty') })).rejects.toThrow('index.html');
  await expect(pack({ ...options, outdir: join(options.page, 'native') })).rejects.toThrow(
    'one another',
  );
  await expect(pack({ ...options, outdir: join(options.page, '..') })).rejects.toThrow(
    'one another',
  );
});

test('no app that is made knows of a server', async () => {
  const options = await app('server', { name: 'Server' });
  const more: object = { dev: 5173 };
  const made = await pack({ ...options, ...more });
  const home = isMac ? join(made, 'Contents/Resources') : options.outdir;
  expect(await Bun.file(join(home, 'okeru.json')).json()).not.toHaveProperty('dev');
  if (isMac)
    expect(await Bun.file(join(made, 'Contents/Info.plist')).text()).not.toContain('Transport');
});

test('a part of the manifest that is wrong is left out, and the version is one', async () => {
  const options = await app('parts', {
    name: 'Parts',
    short_name: 7,
    icons: [{ src: '../small.png', sizes: '1024x1024' }, { src: 'icons/small.png' }],
    file_handlers: [{ action: './', accept: { 'text/plain': ['.txt', '.a/b'], plain: '.b' } }],
  });
  await Bun.write(join(options.page, '../small.png'), 'of somebody else');
  const made = await pack({ ...options, version: '1.2.3-beta.4' });
  const home = isMac ? join(made, 'Contents/Resources') : join(made, '..');
  expect(await Bun.file(join(home, 'okeru.json')).json()).toMatchObject({
    program: 'parts',
    version: '1.2.3-beta.4',
    icon: 'icons/small.png',
    kinds: [{ type: 'text/plain', endings: ['txt'] }],
  });
  await expect(pack({ ...options, version: 'v1.2.3' })).rejects.toThrow('such as 1.2.3');
  await expect(pack({ ...options, version: '1/2' })).rejects.toThrow('such as 1.2.3');
});

test('the pages for files and links are those of the manifest', async () => {
  const links = [
    { protocol: 'Notes', url: './open?link=%s' },
    { protocol: 'web+notes', url: 'open.html#%s' },
    { protocol: 'mailto', url: '/open?link=%s' },
    { protocol: 'c', url: '/open?link=%s' },
    { protocol: 'other', url: '/open' },
    { protocol: 'other', url: 'https://example.com/%s' },
  ];
  const open = {
    file_handlers: [
      { action: './open?file', accept: { 'text/plain': '.txt' } },
      { action: 'https://example.com/', accept: { 'text/css': '.css' } },
    ],
    protocol_handlers: links,
    launch_handler: { client_mode: ['navigate-existing', 'focus-existing'] },
  };
  const made = await pack(await app('links', { name: 'Links', ...open }));
  const home = isMac ? join(made, 'Contents/Resources') : join(made, '..');
  expect(await Bun.file(join(home, 'okeru.json')).json()).toMatchObject({
    kinds: [{ type: 'text/plain', endings: ['txt'], page: '/open?file' }],
    links: [
      { scheme: 'notes', page: '/open?link=%s' },
      { scheme: 'web+notes', page: '/open.html#%s' },
    ],
    reuses: true,
  });
});

test('an app says what it uses, and only that which there is', async () => {
  const options = await app('uses', { name: 'Uses' });
  const allow = { camera: 'to <see>', notifications: '' };
  const made = await pack({ ...options, allow, mayRun: [['git', 'status']] });
  const home = isMac ? join(made, 'Contents/Resources') : join(made, '..');
  expect(await Bun.file(join(home, 'okeru.json')).json()).toMatchObject({
    allow: ['camera', 'notifications'],
    runs: [['git', 'status']],
  });
  const wrong = Object.fromEntries([['commands', '']]);
  await expect(pack({ ...options, allow: wrong })).rejects.toThrow(
    "it is 'commands', which is none of any-command, apps, awake",
  );
  await expect(pack({ ...options, mayRun: [[]] })).rejects.toThrow('it is empty');
  const plist = plistFor(
    aboutOf({ id: 'a.b', name: 'Uses', program: 'uses', version: '1', kinds: [], allow: [] }),
    { short: 'Uses', allow },
  );
  expect(plist).toContain('<key>NSCameraUsageDescription</key><string>to &lt;see&gt;</string>');
  expect(plist).not.toContain('NSMicrophone');
});

test('what the app may use of the disk is written down, and only what can be', async () => {
  const options = await app('disk', { name: 'Disk' });
  const allow = { files: 'to edit' };
  const made = await pack({
    ...options,
    allow,
    files: { read: 'all', write: ['documents/Notes', '/srv/shared'] },
  });
  const home = isMac ? join(made, 'Contents/Resources') : join(made, '..');
  expect(await Bun.file(join(home, 'okeru.json')).json()).toMatchObject({
    allow: ['files'],
    files: { read: ['all'], write: ['documents/Notes', '/srv/shared'] },
  });
  // It would look as if the app might use them
  await expect(pack({ ...options, files: { read: 'all' } })).rejects.toThrow('files');
  await Promise.all(
    ['Notes', 'documents/../.ssh', './here', ''].map(async (name) => {
      await expect(pack({ ...options, allow, files: { write: [name] } })).rejects.toThrow();
    }),
  );
  const plist = plistFor(
    aboutOf({ id: 'a.b', name: 'Disk', program: 'disk', version: '1', kinds: [], allow: [] }),
    { short: 'Disk', allow },
  );
  expect(plist).toContain('<key>NSDocumentsFolderUsageDescription</key><string>to edit</string>');
});

test('an app says for what it looks on the network, and why', async () => {
  const options = await app('finds', { name: 'Finds' });
  const allow = { network: 'To find your printer' };
  const services = ['_ipp._tcp'];
  const made = await pack({ ...options, allow, services });
  const home = isMac ? join(made, 'Contents/Resources') : join(made, '..');
  const about = aboutOf(await Bun.file(join(home, 'okeru.json')).json());
  expect(about).toMatchObject({ allow: ['network'], services });
  const plist = plistFor(about, { short: 'Finds', allow });
  expect(plist).toContain(
    '<key>NSLocalNetworkUsageDescription</key><string>To find your printer</string>',
  );
  expect(plist).toContain('<key>NSBonjourServices</key><array><string>_ipp._tcp</string></array>');
  expect(plist).toContain('<key>NSAllowsLocalNetworking</key><true/>');
  // One without the other would do nothing on a Mac, and say nothing
  await expect(pack({ ...options, allow })).rejects.toThrow('says both');
  await expect(pack({ ...options, services })).rejects.toThrow('says both');
  await expect(pack({ ...options, allow, services: ['ipp'] })).rejects.toThrow('like _ipp._tcp');
});

test.skipIf(isMac)('a helper lies beside the window, and is said to be there', async () => {
  const options = await app('helped', { name: 'Helped' });
  const ending = process.platform === 'win32' ? '.exe' : '';
  const helper = join(folder, 'helped/target/works');
  await expect(pack({ ...options, helper })).rejects.toThrow('Build it first');
  await Bun.write(`${helper}${ending}`, 'helper');
  await pack({ ...options, helper });
  const beside = Bun.file(join(options.outdir, `helped-helper${ending}`));
  expect(await beside.text()).toBe('helper');
  const { mode } = await beside.stat();
  if (process.platform !== 'win32') expect(mode % 0o1000).toBe(0o755);
  expect(await Bun.file(join(options.outdir, 'okeru.json')).json()).toMatchObject({ helper: true });
  // It would be gone before it is looked at
  const inside = pack({ ...options, helper: join(options.outdir, 'works') });
  await expect(inside).rejects.toThrow('written anew');
  await pack(options);
  expect(await beside.exists()).toBe(false);
  expect(await Bun.file(join(options.outdir, 'okeru.json')).json()).not.toHaveProperty('helper');
  expect(await Bun.file(join(options.outdir, 'okeru.json')).json()).not.toHaveProperty(
    'clickThrough',
  );
});

test('only licenses that are known to be fine are let in', () => {
  expect(['MIT', 'MIT/Apache-2.0', '(GPL-3.0 OR MIT) AND Zlib'].map(isFine)).toEqual([
    true,
    true,
    true,
  ]);
  expect(['GPL-3.0', 'MIT AND MPL-2.0', ''].map(isFine)).toEqual([false, false, false]);
});
