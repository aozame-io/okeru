/** `okeru.config.ts`, the command and the Vite plugin, with a window that is only a file: the real one is tried in makers.ts. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { square } from '../../mobile/tests/square';
import type { Config } from '../src/config';
import { toldIn, webviewConfigIn } from '../src/configFile';
import type { webview as Webview } from '../src/vite';

const isMac = process.platform === 'darwin';
let folder = '';
let own = '';
let webview: typeof Webview;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'okeru-config-'));
  own = join(folder, 'package');
  const built = await Bun.build({
    entrypoints: ['cli', 'vite'].map((name) => join(import.meta.dir, `../src/${name}.ts`)),
    target: 'node',
    splitting: true,
    outdir: own,
  });
  expect(built.success).toBe(true);
  const ending = process.platform === 'win32' ? '.exe' : '';
  await Promise.all([
    ...['darwin', 'win32-x64', `${process.platform}-${process.arch}`].map((name) =>
      Bun.write(join(own, 'bin', name, `okeru-webview${ending}`), 'window'),
    ),
    Bun.write(join(own, 'page.js'), 'added'),
    Bun.write(join(own, 'NOTICES.txt'), 'notices'),
  ]);
  ({ webview } = (await import(join(own, 'vite.js'))) as { webview: typeof Webview });
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

async function app(name: string, config?: Config): Promise<string> {
  const root = join(folder, name);
  await Promise.all([
    Bun.write(join(root, 'dist/index.html'), 'start'),
    Bun.write(join(root, 'dist/manifest.webmanifest'), '{ "name": "Notes" }'),
    Bun.write(join(root, 'package.json'), '{ "version": "1.2.3" }'),
    ...(config === undefined
      ? []
      : [
          Bun.write(
            join(root, 'okeru.config.ts'),
            `const config: object = ${JSON.stringify(config)};\nexport default config;`,
          ),
        ]),
  ]);
  return root;
}
async function command(cwd: string, ...args: string[]): Promise<{ code: number; said: string }> {
  const child = Bun.spawn([process.execPath, join(own, 'cli.js'), ...args], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, error, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { code, said: out + error };
}
const about = (...path: string[]): Promise<unknown> =>
  Bun.file(join(...path, 'okeru.json')).json() as Promise<unknown>;

test('the paths are counted from the folder of the file', async () => {
  const root = await app('paths', {
    webview: {
      page: 'dist',
      outdir: join(folder, 'elsewhere'),
      helper: 'target/works',
      installer: { license: 'terms.txt', choices: true },
    },
  });
  expect(await webviewConfigIn(root)).toEqual({
    page: join(root, 'dist'),
    outdir: join(folder, 'elsewhere'),
    helper: join(root, 'target/works'),
    installer: { license: join(root, 'terms.txt'), choices: true },
  });
  expect(await webviewConfigIn(folder)).toEqual({});
  const told = await toldIn(root, { id: 'io.example.app', helper: 'other/works' });
  expect(told.helper).toBe(join(root, 'other/works'));
});

test.skipIf(isMac)('the command needs nothing more, and what it is told goes first', async () => {
  const root = await app('command', {
    webview: { page: 'dist', id: 'io.example.file', allow: { camera: 'To see', tray: '' } },
  });
  expect(await command(root)).toMatchObject({ code: 0 });
  expect(await about(root, 'native')).toMatchObject({
    id: 'io.example.file',
    version: '1.2.3',
    allow: ['camera', 'tray'],
  });
  const told = ['dist', '--id', 'io.example.told', '--allow', 'login', '--app-version', '2.0.0'];
  expect(await command(root, ...told, '--out', 'other')).toMatchObject({ code: 0 });
  expect(await about(root, 'other')).toMatchObject({
    id: 'io.example.told',
    version: '2.0.0',
    allow: ['login'],
  });
});

test.skipIf(isMac)(
  'the folders that the command says take the place of those in the file',
  async () => {
    const files = { read: 'all', write: ['documents'] } as const;
    const root = await app('folders', {
      webview: { page: 'dist', id: 'io.example.file', allow: { files: '' }, files },
    });
    expect(await command(root)).toMatchObject({ code: 0 });
    expect(await about(root, 'native')).toMatchObject({
      files: { read: ['all'], write: ['documents'] },
    });
    expect(await command(root, '--read', 'music', '--read', 'videos')).toMatchObject({ code: 0 });
    expect(await about(root, 'native')).toMatchObject({
      files: { read: ['music', 'videos'], write: [] },
    });
  },
);

test.skipIf(isMac)('an id is enough: the folder, the name and the icon are found', async () => {
  const root = join(folder, 'bare');
  await Promise.all([
    Bun.write(join(root, 'dist/index.html'), '<title>Notes &amp; more</title>'),
    Bun.write(join(root, 'dist/icon.png'), square(512)),
    Bun.write(join(root, 'assets/other.png'), square(600)),
    Bun.write(join(root, 'assets/small.png'), square(100)),
  ]);
  const id = ['--id', 'io.example.bare'];
  const drawnIn = (place: string): string[] => [
    ...new Bun.Glob('icon-512.*.png').scanSync(join(root, place)),
  ];
  expect(await command(root, ...id)).toMatchObject({ code: 0 });
  const [icon] = drawnIn('native/page');
  // The installer takes it from the page, and the folder of the build stays as it was
  expect(await about(root, 'native')).toMatchObject({ name: 'Notes & more', icon });
  expect(drawnIn('dist')).toEqual([]);

  const file = { webview: { manifest: { name: 'Other' }, icon: 'assets/other.png' } };
  await Bun.write(join(root, 'okeru.config.mjs'), `export default ${JSON.stringify(file)};`);
  expect(await command(root, ...id)).toMatchObject({ code: 0 });
  const [other] = drawnIn('native/page');
  expect(other).not.toBe(icon);
  expect(await about(root, 'native')).toMatchObject({ name: 'Other', icon: other });
  const { code, said } = await command(root, ...id, '--icon', 'assets/small.png');
  expect(code).toBe(1);
  expect(said).toContain('100x100');
});

test.skipIf(isMac)('a picture that nobody named and that is too small stops nothing', async () => {
  const root = await app('small');
  await Bun.write(join(root, 'dist/icon.png'), square(100));
  const { code, said } = await command(root, '--id', 'io.example.small');
  expect(code).toBe(0);
  expect(said).toContain('100x100');
  expect(await about(root, 'native')).not.toHaveProperty('icon');
});

test('where nothing was built, that is said', async () => {
  await Bun.write(join(folder, 'unbuilt/package.json'), '{}');
  const { code, said } = await command(join(folder, 'unbuilt'), '--id', 'io.example.app');
  expect(code).toBe(1);
  expect(said).toContain('Build it first');
});

test.skipIf(process.platform !== 'linux')('the installer is told by the file too', async () => {
  const root = await app('installer', {
    webview: {
      page: 'dist',
      outdir: 'made',
      id: 'io.example.file',
      installer: { outdir: 'out', maker: 'Example <hello@example.com>' },
    },
  });
  expect(await command(root)).toMatchObject({ code: 0 });
  const { code, said } = await command(root, 'installer');
  expect(code).toBe(0);
  expect(said).toMatch(/^out\/.+\.deb /u);
});

test('a mistake names the file and the place in it', async () => {
  const wrong = await app('wrong', { webview: { page: 'dist', id: 'nothing' } });
  const { code, said } = await command(wrong);
  expect(code).toBe(1);
  expect(said).toStartWith('okeru-webview: okeru.config.ts, in `webview`: `id`: the id is to be');
  // What is for the other package does not stop this one
  const other = await app('other', { pwa: { worker: 1 as never } });
  const alone = await command(other, 'dist');
  expect(alone.said).toContain('--id is missing');
  const above = await app('above/app', { webview: { id: 'io.example.app' } });
  const outside = await command(join(above, '..'), 'app/dist');
  expect(outside.said).toContain('is not read');
});

const config = (
  root: string,
  names: readonly string[] = ['okeru', 'okeru-webview'],
): Parameters<ReturnType<typeof Webview>['configResolved']>[0] => ({
  root,
  base: '/',
  command: 'build',
  build: { outDir: 'dist', ssr: false },
  plugins: names.map((name) => ({ name })),
});

test.skipIf(isMac)('Vite makes the app of what it built', async () => {
  const root = await app('vite', { webview: { id: 'io.example.file', allow: { tray: '' } } });
  const plugin = webview({ id: 'io.example.told' });
  await plugin.configResolved(config(root));
  await plugin.closeBundle.handler();
  expect(await about(root, 'native')).toMatchObject({
    id: 'io.example.told',
    version: '1.2.3',
    allow: ['tray'],
  });
});

test('the server of Vite makes no app', async () => {
  const root = await app('served', { webview: { id: 'io.example.app' } });
  const plugin = webview();
  await plugin.configResolved({ ...config(root), command: 'serve', base: '/app/' });
  await plugin.closeBundle.handler();
  expect(await Bun.file(join(root, 'native/okeru.json')).exists()).toBe(false);
});

test('Vite is told what cannot work', async () => {
  const root = await app('refused');
  await expect(webview().configResolved({ ...config(root), base: '/app/' })).rejects.toThrow(
    '`base` is /app/',
  );
  await expect(webview().configResolved(config(root, ['okeru-webview', 'okeru']))).rejects.toThrow(
    'after okeru()',
  );
  const plugin = webview();
  await plugin.configResolved(config(root));
  await expect(plugin.closeBundle.handler()).rejects.toThrow('okeru-webview: `id` is missing');
});
