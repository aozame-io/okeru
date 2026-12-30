/** What is written into an installer. That each system installs and removes it is tried in installer.ts. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { writeIco } from '../../core/src/picture/png';
import { debVersion, makeDeb } from '../src/installer/deb';
import { makeInstaller } from '../src/installer/index';
import { distributionFor } from '../src/installer/pkg';
import { scriptFor, writeBmp } from '../src/installer/setup';
import { tarOf } from '../src/installer/tar';
import { aboutIn, aboutOf, installerOf } from '../src/model/about';

const about = aboutOf({
  id: 'io.example.Memo',
  name: 'メモ & "$HOME"',
  program: 'memo',
  version: '1.2.3-beta.4',
  icon: 'icon.png',
  allow: [],
  kinds: [{ type: 'application/x-memo', endings: ['memo', 'mm'] }],
  links: [{ scheme: 'web+memo', page: '/open?link=%s' }],
  shortcuts: [
    { name: '新しい\\メモ', url: '/new?a=%20&b=$1' },
    { name: 'List', url: '/list' },
  ],
  fileMenu: [{ name: '縮める & $x', url: '/a%20b', files: ['png', 'a$b'] }],
});
const LONG = `${'長い名前'.repeat(12)}.txt`;
async function modeOf(path: string): Promise<number> {
  const { mode } = await Bun.file(path).stat();
  return mode % 0o1000;
}
let folder = '';
const home = (): string => join(folder, 'app');

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'okeru-installer-'));
  await Promise.all([
    Bun.write(join(home(), 'memo'), 'window'),
    Bun.write(join(home(), 'memo-helper'), 'helper'),
    Bun.write(join(home(), 'page', LONG), 'long'),
    Bun.write(
      join(home(), 'page/icon.png'),
      Bun.file(join(import.meta.dir, '../e2e/sample/icon.png')),
    ),
  ]);
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

test.skipIf(process.platform !== 'linux')(
  'a package for Debian, as its own tools read it',
  async () => {
    const installer = installerOf({
      about,
      home: home(),
      maker: 'Example\nEvil: yes',
      choices: false,
      license: join(home(), 'page', LONG),
      outdir: folder,
    });
    const path = await makeDeb(installer);
    expect(path).toContain('memo_1.2.3~beta.4_');
    const fields = await Bun.$`dpkg-deb --field ${path}`.text();
    expect(fields).toContain('Package: io.example.memo\n');
    expect(fields).toContain('Maintainer: Example Evil: yes\n');
    const into = join(folder, 'unpacked');
    await Bun.$`dpkg-deb --raw-extract ${path} ${into}`.quiet();
    await Bun.$`md5sum --check --quiet DEBIAN/md5sums`.cwd(into);
    const own = join(into, 'opt/io.example.memo');
    expect(await Bun.file(join(own, 'page', LONG)).text()).toBe('long');
    expect(await modeOf(join(own, 'memo'))).toBe(0o755);
    expect(await modeOf(join(own, 'memo-helper'))).toBe(0o755);
    expect(await modeOf(join(own, 'page', LONG))).toBe(0o644);
    const entry = await Bun.file(
      join(into, 'usr/share/applications/io.example.Memo.desktop'),
    ).text();
    expect(entry).toContain('Exec="/opt/io.example.memo/memo" %F\n');
    expect(entry).toContain('MimeType=application/x-memo;\n');
    const link = await Bun.file(
      join(into, 'usr/share/applications/io.example.Memo-link.desktop'),
    ).text();
    expect(link).toContain('Exec="/opt/io.example.memo/memo" --link %u\n');
    expect(link).toContain('NoDisplay=true\nMimeType=x-scheme-handler/web+memo;\n');
    expect(entry).toContain('Actions=page-0;page-1;\n');
    expect(entry).toContain(
      String.raw`
[Desktop Action page-0]
Name=新しい\\メモ
Exec="/opt/io.example.memo/memo" "--open=/new?a=%%20&b=\\$1"
`,
    );
    if (Bun.which('desktop-file-validate') !== null)
      await Bun.$`desktop-file-validate usr/share/applications/io.example.Memo.desktop`.cwd(into);
    const kinds = await Bun.file(join(into, 'usr/share/mime/packages/io.example.Memo.xml')).text();
    expect(kinds).toContain('<glob pattern="*.memo"/><glob pattern="*.mm"/>');
    expect(kinds).toContain('&amp; &quot;$HOME&quot;');
    expect(await Bun.file(join(into, 'usr/share/doc/io.example.memo/copyright')).text()).toBe(
      'long',
    );
    const icon = Bun.file(join(into, 'usr/share/icons/hicolor/48x48/apps/io.example.Memo.png'));
    expect(await icon.exists()).toBe(true);
  },
);

test.skipIf(process.platform !== 'linux')(
  'a package for Debian asks for what the app is allowed to use',
  async () => {
    const recommended = async (...allow: (typeof about.allow)[number][]): Promise<string> => {
      const outdir = await mkdtemp(join(folder, 'asks-'));
      const all = { about: { ...about, allow }, home: home(), maker: 'Example', choices: false };
      const path = await makeDeb(installerOf({ ...all, outdir }));
      const field = await Bun.$`dpkg-deb --field ${path} Recommends`.text();
      return field.trim();
    };
    expect(await recommended('notifications')).toBe('');
    expect(await recommended('tray')).toBe('libayatana-appindicator3-1');
    expect(await recommended('microphone')).toBe('gstreamer1.0-plugins-bad');
    expect(await recommended('camera')).toBe('gstreamer1.0-plugins-bad, gstreamer1.0-pipewire');
  },
);

test('a version before 1.2.3 is before it in a package, too', () => {
  const versionOf = (version: string): string => debVersion(aboutOf({ ...about, version }).version);
  expect(versionOf('1.2.3-rc.1')).toBe('1.2.3~rc.1');
  expect(() => versionOf('next')).toThrow('1.2.3');
});

test('a name that has the length of a field is written whole', () => {
  const names = [99, 100, 101].map((length) => 'a'.repeat(length));
  const text = Buffer.from(
    tarOf(
      names.map((name) => ({ name })),
      0,
    ),
  ).toString('latin1');
  names.forEach((name) => expect(text).toContain(`${name}\0`));
});

test('nothing in a name is read by NSIS', () => {
  const installer = installerOf({
    about,
    home: '/app',
    maker: 'A\n!system "bad"',
    choices: true,
    welcome: 'Hi\n!system "bad"',
    outdir: '/',
  });
  const script = scriptFor({ ...installer, path: '/out.exe' });
  expect(script).toContain(String.raw`"メモ & $\"$$HOME$\""`);
  expect(script).not.toContain('\n!system');
  expect(script).toContain(String.raw`Software\Classes\.memo\OpenWithProgids`);
});

test.skipIf(Bun.which('makensis') === null)('NSIS makes an installer of the script', async () => {
  await Promise.all(
    ['memo.exe', 'memo-helper.exe', 'page.js', 'NOTICES.txt', 'okeru.json', 'icon.png'].map(
      (name) => Bun.write(join(home(), name), name),
    ),
  );
  // Plain, and with all that can be added
  const files = {
    license: join(home(), 'page.js'),
    icon: join(folder, 'icon.ico'),
    picture: join(folder, 'picture.bmp'),
  };
  const all = { choices: true, welcome: 'Hi $HOME\n"you"' };
  const picture = { width: 3, height: 2, dots: new Uint8Array(24).fill(90) };
  await Promise.all([
    Bun.write(files.icon, writeIco(await Bun.file(join(home(), 'page/icon.png')).bytes(), 0)),
    Bun.write(files.picture, writeBmp(picture)),
  ]);
  await Promise.all(
    [{ choices: false }, all].map(async (options, at) => {
      const path = join(folder, `memo-${String(at)}.exe`);
      const script = join(folder, `memo-${String(at)}.nsi`);
      const text = scriptFor({
        ...installerOf({
          about: { ...about, ...(options.choices ? { helper: 'lines' } : {}) },
          home: home(),
          maker: 'A',
          outdir: folder,
          ...options,
        }),
        path,
        ...(options.choices ? files : {}),
      });
      await Bun.write(script, `\u{FEFF}${text}`);
      // Without a language, the one for Linux crashes on a file whose name is not in English
      await Bun.$`makensis -WX ${script}`.env({ ...process.env, LC_ALL: 'C.UTF-8' }).quiet();
      expect(await Bun.file(path).exists()).toBe(true);
    }),
  );
});

test('the helper is put there where the app has one, and always removed', () => {
  const parts = { home: '/app', maker: 'A', choices: false, outdir: '/' };
  const scripts = [about, { ...about, helper: 'lines' }].map((one) =>
    scriptFor({ ...installerOf({ about: one, ...parts }), path: '/out.exe' }),
  );
  expect(scripts.map((script) => /^File .*memo-helper\.exe"$/mu.test(script))).toEqual([
    false,
    true,
  ]);
  scripts.forEach((script) => {
    expect(script).toContain('!define HELPER "memo-helper.exe"');
    expect(script.match(/!insertmacro FREE "\$INSTDIR\\\$\{HELPER\}"/gu)).toHaveLength(2);
  });
});

test('a picture for Windows is the other way round, on white', () => {
  const dots = Uint8Array.of(1, 2, 3, 255, 9, 9, 9, 0, 4, 5, 6, 255, 7, 8, 9, 255);
  const file = writeBmp({ width: 2, height: 2, dots });
  expect(file.length).toBe(54 + 16);
  expect([...file.subarray(54)]).toEqual([6, 5, 4, 9, 8, 7, 0, 0, 3, 2, 1, 255, 255, 255, 0, 0]);
});

test('an installer for a Mac asks for whom the app is, and shows only what there is', () => {
  const installer = installerOf({ about, home: '.', maker: 'A', choices: true, outdir: '.' });
  const plain = distributionFor(installer);
  expect(plain).toContain('enable_currentUserHome="true"');
  expect(plain).toContain('<title>メモ &amp; "$HOME"</title>');
  expect(plain).not.toContain('license');
  expect(plain).toContain('hostArchitectures="arm64"');
  expect(distributionFor(installerOf({ ...installer, license: 'a.txt' }))).toContain(
    '<license file=',
  );
});

test('what this version did not write is not read', async () => {
  const other = join(folder, 'other');
  await Bun.write(join(other, 'okeru.json'), JSON.stringify({ ...about, id: '../app' }));
  await expect(aboutIn(other)).rejects.toThrow('Make the app again: `id`');
  expect(await aboutIn(join(folder, 'nowhere'))).toBeUndefined();
});

test('an app that is still being made is not handed out', async () => {
  const making = join(folder, 'making');
  const inside = process.platform === 'darwin' ? join(making, 'Contents/Resources') : making;
  await Bun.write(join(inside, 'okeru.json'), JSON.stringify({ ...about, dev: 5173 }));
  const wrong = makeInstaller({ app: making, outdir: folder });
  await expect(wrong).rejects.toThrow('is one of `okeru-webview dev`');
});

test('where there is no app is said', async () => {
  const wrong = makeInstaller({ app: join(folder, 'nowhere'), outdir: folder });
  await expect(wrong).rejects.toThrow('there is no app');
});
