/** What a package for the Microsoft Store says. That Windows installs it is tried in store.ts, by install.ts. */
import { expect, test } from 'bun:test';

import { makeInstaller } from '../src/index';
import { manifestFor, placed, storeVersion } from '../src/installer/store';
import { aboutOf } from '../src/model/about';
import { configOf } from '../src/model/options';

const store = {
  name: '12345Example.Notes',
  publisher: 'CN=01234567-89AB-CDEF-0123-456789ABCDEF',
  publisherName: 'Example & "Sons"',
};
const settings = (more: object = {}): NonNullable<Parameters<typeof manifestFor>[1]> => {
  const found = configOf({ installer: { store: { ...store, ...more } } });
  if ('wrong' in found) throw new Error(found.wrong);
  return found.value.installer?.store as Parameters<typeof manifestFor>[1];
};
const about = aboutOf({
  id: 'io.example.notes',
  name: 'メモ & <"x">',
  program: 'notes',
  version: '1.2.3',
  icon: 'icon.png',
  allow: ['login', 'camera', 'tray', 'notifications'],
  command: 'notes',
  kinds: [
    { type: 'application/x-memo', endings: ['Memo', 'tar.gz'] },
    { type: 'text/plain', endings: ['memo', 'txt'] },
  ],
  links: [
    { scheme: 'web+notes', page: '/open?link=%s' },
    { scheme: 'a'.repeat(40), page: '/open?link=%s' },
  ],
});

test('it says what an installer writes into the registry', async () => {
  const text = manifestFor(about, settings(), ['ja', 'en-us']);
  const found: string[] = [];
  const read = new HTMLRewriter().on('*', {
    element(element) {
      const all = [...element.attributes].map(([name, value]) => `${name}=${value}`);
      found.push([element.tagName, ...all].join(' '));
    },
  });
  await read.transform(new Response(text)).text();
  const has = (start: string): string[] => found.filter((one) => one.startsWith(start));
  expect(has('identity')).toEqual([
    `identity name=${store.name} publisher=${store.publisher} version=1.2.3.0 processorarchitecture=x64`,
  ]);
  expect(has('resource ')).toEqual(['resource language=ja', 'resource language=en-us']);
  expect(text.match(/<uap:FileType>[^<]*/gu)).toEqual([
    '<uap:FileType>.memo',
    '<uap:FileType>.txt',
  ]);
  expect(text.match(/<uap3:Protocol [^>]*/gu)).toEqual([
    '<uap3:Protocol Name="web+notes" Parameters="--link &quot;%1&quot;"/',
    // The window writes the same (host/src/notices/windows.rs)
    '<uap3:Protocol Name="okeru-191c9b7775f26b2a" Parameters="--notice &quot;%1&quot;"/',
  ]);
  expect(text).toContain('<uap5:StartupTask TaskId="login" Enabled="false"');
  expect(text).toContain('<uap5:ExecutionAlias Alias="notes.exe"/>');
  expect(text.match(/Capability Name="[^"]*/gu)).toEqual([
    'Capability Name="runFullTrust',
    'Capability Name="webcam',
  ]);
  expect(text).toContain('<DisplayName>メモ &amp; &lt;&quot;x&quot;&gt;</DisplayName>');
  expect(text).toContain('Example &amp; &quot;Sons&quot;');
});

test('an app that uses none of it has no extensions', () => {
  const plain = aboutOf({ ...about, allow: [], kinds: [], links: [], command: undefined });
  expect(manifestFor(plain, settings(), ['ja'])).not.toContain('Extension');
});

test('the Store takes only some versions', () => {
  expect(storeVersion('1.2.3')).toBe('1.2.3.0');
  ['0.9.0', '1.2', '1.2.3-beta.1', '1.2.65536', '1.2.3.4'].forEach((version) => {
    expect(() => storeVersion(version)).toThrow('does not take the version');
  });
});

test('what is copied wrongly from Partner Center is told', () => {
  expect(() => settings({ publisher: 'Example' })).toThrow('Package/Identity/Publisher');
  expect(() => settings({ name: 'a b c' })).toThrow('Package/Identity/Name');
  expect(() => settings({ languages: ['Japanese language'] })).toThrow('ja or en-us');
  expect(() => settings({ publicher: 'CN=a' })).toThrow('publicher');
});

test('a small picture is not drawn larger', () => {
  const dots = new Uint8Array(4 * 4 * 4).fill(255);
  const picture = placed({ width: 4, height: 4, dots }, 10, 8);
  const alpha = (x: number, y: number): number => picture.dots[(y * 10 + x) * 4 + 3] ?? -1;
  expect([alpha(2, 3), alpha(3, 3), alpha(6, 6), alpha(7, 6)]).toEqual([0, 255, 255, 0]);
});

test.skipIf(process.platform === 'win32')('it is made on Windows', async () => {
  const folder = `${import.meta.dir}/nowhere`;
  await expect(makeInstaller({ app: folder, outdir: folder, store })).rejects.toThrow(
    'there is no app',
  );
});
