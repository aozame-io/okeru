/** What is written into an installer. That each system installs and removes it is tried in installer.ts. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { debVersion, makeDeb } from '../src/installer/deb';
import { makeInstaller } from '../src/installer/index';
import { scriptFor } from '../src/installer/setup';
import { tarOf } from '../src/installer/tar';

const about = {
  id: 'io.example.Memo',
  name: 'メモ & "$HOME"',
  program: 'memo',
  version: '1.2.3-beta.4',
  icon: 'icon.png',
  kinds: [{ type: 'application/x-memo', endings: ['memo', 'mm'] }],
};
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
    Bun.write(join(home(), 'page', LONG), 'long'),
    Bun.write(join(home(), 'page/icon.png'), Bun.file(join(import.meta.dir, 'sample/icon.png'))),
  ]);
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

test.skipIf(process.platform !== 'linux')(
  'a package for Debian, as its own tools read it',
  async () => {
    const installer = { about, home: home(), maker: 'Example\nEvil: yes', outdir: folder };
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
    expect(await modeOf(join(own, 'page', LONG))).toBe(0o644);
    const entry = await Bun.file(
      join(into, 'usr/share/applications/io.example.Memo.desktop'),
    ).text();
    expect(entry).toContain('Exec="/opt/io.example.memo/memo" %F\n');
    expect(entry).toContain('MimeType=application/x-memo;\n');
    const kinds = await Bun.file(join(into, 'usr/share/mime/packages/io.example.Memo.xml')).text();
    expect(kinds).toContain('<glob pattern="*.memo"/><glob pattern="*.mm"/>');
    expect(kinds).toContain('&amp; &quot;$HOME&quot;');
    const icon = Bun.file(join(into, 'usr/share/icons/hicolor/48x48/apps/io.example.Memo.png'));
    expect(await icon.exists()).toBe(true);
  },
);

test('a version before 1.2.3 is before it in a package, too', () => {
  expect(debVersion('1.2.3-rc.1')).toBe('1.2.3~rc.1');
  expect(() => debVersion('next')).toThrow('1.2.3');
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
  const script = scriptFor(about, { home: '/app', maker: 'A\n!system "bad"', path: '/out.exe' });
  expect(script).toContain(String.raw`"メモ & $\"$$HOME$\""`);
  expect(script).not.toContain('\n!system');
  expect(script).toContain(String.raw`Software\Classes\.memo\OpenWithProgids`);
});

test.skipIf(Bun.which('makensis') === null)('NSIS makes an installer of the script', async () => {
  await Promise.all(
    ['memo.exe', 'page.js', 'NOTICES.txt', 'okeru.json', 'icon.png'].map((name) =>
      Bun.write(join(home(), name), name),
    ),
  );
  const path = join(folder, 'memo-setup.exe');
  const script = join(folder, 'setup.nsi');
  await Bun.write(script, `\u{FEFF}${scriptFor(about, { home: home(), maker: 'A', path })}`);
  // Without a language, the one for Linux crashes on a file whose name is not in English
  await Bun.$`makensis -WX ${script}`.env({ ...process.env, LC_ALL: 'C.UTF-8' }).quiet();
  expect(await Bun.file(path).exists()).toBe(true);
});

test('where there is no app is said', async () => {
  const wrong = makeInstaller({ app: join(folder, 'nowhere'), outdir: folder });
  await expect(wrong).rejects.toThrow('there is no app');
});
