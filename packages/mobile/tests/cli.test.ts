/** The command line, as a person runs it. What it makes is built and opened in device.ts. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const id = 'io.example.app';
const NATIVE = join(import.meta.dir, '../native');
const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path fill="red" d="M0 0h9v9H0z"/></svg>';
let folder = '';

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'okeru mobile '));
  await Bun.build({
    entrypoints: [join(import.meta.dir, '../src/cli.ts')],
    target: 'node',
    outdir: join(folder, 'package'),
  });
  await Bun.write(join(folder, 'package/page.js'), 'added');
  await Bun.$`cp -R ${NATIVE} ${join(folder, 'package/native')}`;
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

/** A project with a built web app in `dist`. */
async function project(
  name: string,
  files: Readonly<Record<string, string>> = {},
): Promise<string> {
  const root = join(folder, name);
  const all = {
    'package.json': '{"name":"a","version":"1.2.3"}',
    'dist/index.html': '<!doctype html><head><title>a</title></head>',
    'dist/icon.svg': ICON,
    'dist/manifest.webmanifest': JSON.stringify({ name: 'My app', icons: [{ src: 'icon.svg' }] }),
    ...files,
  };
  await Promise.all(Object.entries(all).map(([path, text]) => Bun.write(join(root, path), text)));
  return root;
}
type Said = { code: number; out: string; error: string };
async function cli(cwd: string, ...args: readonly string[]): Promise<Said> {
  const command = [process.execPath, join(folder, 'package/cli.js'), ...args];
  const child = Bun.spawn(command, { cwd, stdout: 'pipe', stderr: 'pipe' });
  const [code, out, error] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { code, out, error };
}
const textIn = (...path: readonly string[]): Promise<string> => Bun.file(join(...path)).text();

test('what is said on the command line is in both projects', async () => {
  const root = await project('said');
  const args = ['--id', id, '--build', '7', '--allow', 'camera=For a = b', '--team', 'A1B2C3D4E5'];
  const { code, out, error } = await cli(root, 'dist', ...args);
  expect({ code, error }).toEqual({ code: 0, error: '' });
  expect(out).toContain('ready to open in Xcode');
  expect(out).toContain('ready to open in Android Studio');
  const ios = join(root, 'mobile/ios');
  const names = await readdir(ios, { recursive: true });
  const plist = names.find((name) => name.endsWith('Info.plist')) ?? '';
  expect(await textIn(ios, plist)).toContain('<string>For a = b</string>');
  expect(await textIn(ios, 'App.xcodeproj/project.pbxproj')).toContain('A1B2C3D4E5');
  const gradle = await textIn(root, 'mobile/android/app/build.gradle.kts');
  expect(gradle).toContain('versionCode = 7\n');
  // Of package.json
  expect(gradle).toContain('versionName = "1.2.3"');
});

test('the command line goes before okeru.config.ts', async () => {
  const mobile = { page: 'dist', id: 'io.example.file', version: '2.0.0', devices: ['android'] };
  const root = await project('file', {
    'okeru.config.ts': `export default ${JSON.stringify({ mobile })}`,
  });
  const { code, out } = await cli(root, '--id', id, '--out', 'made');
  expect(code).toBe(0);
  expect(out).not.toContain('Xcode');
  const gradle = await textIn(root, 'made/android/app/build.gradle.kts');
  expect(gradle).toContain(`applicationId = "${id}"`);
  expect(gradle).toContain('versionName = "2.0.0"');
});

test('what is wrong is said in one line, and nothing is written', async () => {
  const root = await project('wrong');
  const before = await readdir(root);
  const cases: [string[], string][] = [
    [[], '--id is missing'],
    [['dits', '--id', id], 'Did you mean dist?'],
    [
      ['dist', '--id', id, '--allw', 'camera=a'],
      'there is no option --allw. Did you mean --allow?',
    ],
    [['dist'], '--id is missing'],
    [['dist', 'more', '--id', id], 'name one folder'],
    [['dist', '--id', 'bad'], 'not bad'],
    [['dist', '--id', id, '--build', 'abc'], '`build`: it has to be a number, and is NaN'],
    [['dist', '--id', id, '--for', 'watch'], 'and not watch'],
    [['dist', '--id', id, '--allow', 'nose=a'], "'nose', which is none of"],
    [['dist', '--id', id, '--out', 'dist/in'], 'cannot lie in one another'],
    [['dist', '--id', id, '--out', '.'], 'cannot lie in one another'],
    [['nothing', '--id', id], 'there is no folder nothing'],
    [['run'], 'name one of iphone, ipad, android'],
    [['run', 'android'], 'there is no app in mobile'],
  ];
  const all = await Promise.all(cases.map(([args]) => cli(root, ...args)));
  all.forEach(({ code, out, error }, at) => {
    expect({ code, out }).toEqual({ code: 1, out: '' });
    expect(error).toStartWith('okeru-mobile: ');
    expect(error.trim().split('\n')).toHaveLength(1);
    expect(error).toContain(cases[at]?.[1] ?? '');
  });
  expect(await readdir(root)).toEqual(before);
});

test('an app is opened only on what it was made for', async () => {
  const root = await project('made');
  await cli(root, 'dist', '--id', id, '--for', 'android');
  const { code, error } = await cli(root, 'run', 'ipad');
  expect(code).toBe(1);
  expect(error).toContain('was not made for ipad, but for android');
});
