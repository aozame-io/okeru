/** What the app says in many languages, and what each system is given of it. */
import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { appleStrings, forAndroid, forApple, forLinux } from '../../core/src/app/languages';
import { manifestIn } from '../../core/src/app/manifestIn';
import { makeDeb } from '../src/installer/deb';
import { textsOf } from '../src/installer/pkg';
import { scriptFor } from '../src/installer/setup';
import { manifestFor } from '../src/installer/store';
import { textsFor } from '../src/installer/storeTexts';
import { languagesFor } from '../src/installer/texts';
import { plistFor } from '../src/macApp';
import { aboutOf, installerOf } from '../src/model/about';
import { configOf, packSettings } from '../src/model/options';

const about = aboutOf({
  id: 'io.example.notes',
  name: 'Notes',
  names: { ja: 'メモ', 'zh-Hant': '筆記', eo: 'Notoj' },
  lang: 'en',
  program: 'notes',
  version: '1.2.3',
  allow: ['camera'],
  kinds: [{ type: 'application/x-notes', endings: ['notes'] }],
  links: [],
  shortcuts: [{ name: 'New', names: { ja: '新しいメモ' }, url: '/new' }],
  fileMenu: [{ name: { en: 'Open & read', ja: 'メモで開く' }, url: '/', files: ['notes'] }],
  installerTexts: { desktop: { ko: '바탕 화면에 바로 가기 만들기', ja: 'デスクトップにも置く' } },
});
let folder = '';
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'okeru-languages-'));
  await Promise.all(
    ['notes', 'notes.exe', 'page.js', 'NOTICES.txt', 'okeru.json', 'page/index.html'].map((name) =>
      Bun.write(join(folder, 'app', name), name),
    ),
  );
  await Promise.all([
    Bun.write(join(folder, 'terms.txt'), 'the terms'),
    Bun.write(join(folder, 'terms.ja.txt'), '利用規約'),
  ]);
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});
const installer = (more: object = {}): ReturnType<typeof installerOf> =>
  installerOf({
    about,
    home: join(folder, 'app'),
    maker: 'A',
    choices: true,
    outdir: folder,
    license: { en: join(folder, 'terms.txt'), ja: join(folder, 'terms.ja.txt') },
    welcome: { en: 'Hello', ja: 'ようこそ\n次へ' },
    ...more,
  });

test('each system calls the languages in its own way', () => {
  expect(['ja', 'zh-TW', 'zh-HK', 'zh', 'pt-BR'].map((tag) => forApple(tag))).toEqual([
    'ja',
    'zh-Hant',
    'zh-HK',
    'zh-Hans',
    'pt-BR',
  ]);
  expect(['ja', 'zh-Hant', 'pt-BR'].map((tag) => forAndroid(tag))).toEqual([
    'values-b+ja',
    'values-b+zh+Hant',
    'values-b+pt+BR',
  ]);
  expect(['ja', 'zh-Hant', 'pt-BR'].map((tag) => forLinux(tag))).toEqual([
    ['ja'],
    ['zh_TW', 'zh_HK'],
    ['pt_BR'],
  ]);
  expect(appleStrings({ 'a.strings': { one: 'a' } }, 'ja')).toEqual({
    region: 'ja',
    strings: new Map(),
  });
});

test('the names of the manifest are read, and a wrong one does not stop the app', async () => {
  const page = join(folder, 'page');
  const manifest = {
    name: 'Notes',
    lang: 'en',
    name_localized: { ja: { value: 'わたしのメモ', lang: 'ja' }, ko: ' ' },
    short_name_localized: { ja: 'メモ', de: 'Notizen' },
    shortcuts: [{ name: 'New', name_localized: { ja: '新規' }, url: '/new' }],
  };
  await Bun.write(join(page, 'index.html'), '<title>x</title>');
  const said: Readonly<Record<string, unknown>> = await manifestIn(page, {
    manifest,
    root: folder,
  });
  expect(said['names']).toEqual({ ja: 'わたしのメモ', de: 'Notizen' });
  expect(said['shorts']).toEqual({ ja: 'メモ', de: 'Notizen' });
  expect(said['shortcuts']).toEqual([{ name: 'New', names: { ja: '新規' }, url: '/new' }]);
  const { lang: _lang, ...rest } = manifest;
  const { notes } = await manifestIn(page, { manifest: rest, root: folder });
  expect(notes.join('\n')).toContain('Write it as `lang`');
  const wrong = { ...manifest, name_localized: { 'not a language!': 'x' } };
  const other = await manifestIn(page, { manifest: wrong, root: folder });
  expect(String(other.name)).toBe('Notes');
  expect(other.notes.join('\n')).toContain('name_localized');
});

test('a Mac has the names, the reasons and the entries in each language', () => {
  const { allow } = packSettings({
    page: 'dist',
    outdir: 'app',
    id: 'io.example.notes',
    allow: { camera: { en: 'To take "photos"', ja: '写真を撮るため' }, tray: true },
  });
  const reasons: unknown = allow;
  expect(reasons).toEqual({
    camera: { en: 'To take "photos"', ja: '写真を撮るため' },
    tray: '',
  });
  const { info, strings } = plistFor(about, { short: 'Notes', shorts: about.names, allow });
  expect(info).toContain('<key>CFBundleDevelopmentRegion</key><string>en</string>');
  expect(info).toContain('<key>LSHasLocalizedDisplayName</key><true/>');
  expect(info).toContain('<key>CFBundleDisplayName</key><string>Notes</string>');
  expect(info).toContain('<string>To take "photos"</string>');
  expect([...strings.keys()].filter((path) => path.startsWith('ja'))).toEqual([
    'ja.lproj/InfoPlist.strings',
    'ja.lproj/ServicesMenu.strings',
  ]);
  expect(strings.get('ja.lproj/InfoPlist.strings')).toBe(
    '"CFBundleName" = "メモ";\n"CFBundleDisplayName" = "メモ";\n"NSCameraUsageDescription" = "写真を撮るため";\n',
  );
  expect(strings.get('zh-Hant.lproj/InfoPlist.strings')).toContain(
    String.raw`"To take \"photos\""`,
  );
  expect(strings.get('ja.lproj/ServicesMenu.strings')).toBe('"Open & read" = "メモで開く";\n');
});

test('an app in one language gets no files for others', () => {
  const plain = aboutOf({ ...about, names: undefined, fileMenu: [], lang: 'ja', name: 'メモ' });
  const { info, strings } = plistFor(plain, { short: 'メモ', allow: { camera: '撮るため' } });
  expect(strings.size).toBe(0);
  expect(info).toContain('<key>CFBundleDevelopmentRegion</key><string>ja</string>');
  expect(info).not.toContain('LSHasLocalizedDisplayName');
});

test('the installer for Windows speaks the languages of the app, and those of okeru', () => {
  const warned = spyOn(console, 'warn').mockImplementation(() => {});
  const script = scriptFor({
    ...installer(),
    license: { en: 'C:\\terms.txt', ja: 'C:\\terms.ja.txt' },
    path: '/out.exe',
  });
  warned.mockRestore();
  const lines = script.split('\n');
  expect(lines.filter((line) => line.startsWith('!insertmacro MUI_LANGUAGE'))).toEqual(
    ['English', 'Japanese', 'SimpChinese', 'TradChinese', 'Korean'].map(
      (name) => `!insertmacro MUI_LANGUAGE ${name}`,
    ),
  );
  [
    ['LangString appName', 'JAPANESE', String.raw`"メモ"`],
    ['LangString appName', 'KOREAN', String.raw`"Notes"`],
    ['LangString link', 'TRADCHINESE', String.raw`"筆記.lnk"`],
    ['LangString desktop', 'JAPANESE', String.raw`"デスクトップにも置く"`],
    ['LangString desktop', 'KOREAN', String.raw`"바탕 화면에 바로 가기 만들기"`],
    ['LangString onlyMe', 'KOREAN', String.raw`"Only for me"`],
    ['LangString menu0', 'JAPANESE', String.raw`"メモで開く"`],
    ['LangString menu0', 'ENGLISH', String.raw`"Open && read"`],
    ['LangString welcome', 'JAPANESE', String.raw`"ようこそ$\r$\n次へ"`],
    ['LicenseLangString terms', 'JAPANESE', String.raw`"C:\terms.ja.txt"`],
    ['LicenseLangString terms', 'KOREAN', String.raw`"C:\terms.txt"`],
  ].forEach(([what = '', language = '', text = '']) =>
    expect(lines).toContain(`${what} \${LANG_${language}} ${text}`),
  );
  expect(languagesFor(['pt-BR', 'pt-PT', 'zh-HK', 'nb', 'tlh'])).toEqual({
    known: new Map([
      ['English', 'en'],
      ['Japanese', 'ja'],
      ['SimpChinese', 'zh-Hans'],
      ['TradChinese', 'zh-Hant'],
      ['PortugueseBR', 'pt-BR'],
      ['Portuguese', 'pt-PT'],
      ['Norwegian', 'nb'],
    ]),
    unknown: ['tlh'],
  });
});

test.skipIf(Bun.which('makensis') === null)('NSIS takes all of the languages', async () => {
  const warned = spyOn(console, 'warn').mockImplementation(() => {});
  const all = installer();
  const files = [join(folder, 'terms.txt'), join(folder, 'terms.ja.txt')] as const;
  await Promise.all(files.map(async (path) => Bun.write(path, `\u{FEFF}${path}`)));
  const path = join(folder, 'notes-setup.exe');
  const text = scriptFor({ ...all, license: { en: files[0], ja: files[1] }, path });
  warned.mockRestore();
  const script = join(folder, 'notes.nsi');
  await Bun.write(script, `\u{FEFF}${text}`);
  await Bun.$`makensis -WX ${script}`.env({ ...process.env, LC_ALL: 'C.UTF-8' }).quiet();
  expect(await Bun.file(path).exists()).toBe(true);
});

test.skipIf(process.platform !== 'linux')('the menu of Linux has the names', async () => {
  await Bun.write(join(folder, 'app/notes'), 'window');
  const path = await makeDeb(installer());
  const into = join(folder, 'deb');
  await Bun.$`dpkg-deb --raw-extract ${path} ${into}`.quiet();
  const entry = await Bun.file(
    join(into, 'usr/share/applications/io.example.notes.desktop'),
  ).text();
  expect(entry).toContain('Name=Notes\nName[en]=Notes\nName[ja]=メモ\nName[zh_TW]=筆記\n');
  expect(entry).toContain('Name=New\nName[en]=New\nName[ja]=新しいメモ\n');
  const mime = await Bun.file(join(into, 'usr/share/mime/packages/io.example.notes.xml')).text();
  expect(mime).toContain('<comment>Notes</comment>');
  expect(mime).toContain('<comment xml:lang="ja">メモ</comment>');
  const terms = await Bun.file(join(into, 'usr/share/doc/io.example.notes/copyright')).text();
  expect(terms).toContain('terms');
});

test('the installer of a Mac has a folder for each language, with English for all others', async () => {
  const files = await textsOf(installer({ license: undefined }));
  expect(files.get('ja.lproj/welcome.txt')).toBe('ようこそ\n次へ');
  expect(files.get('zh-Hant.lproj/welcome.txt')).toBe('Hello');
  expect(files.get('ja.lproj/Localizable.strings')).toBe('"Notes" = "メモ";\n');
  expect(files.has('en.lproj/welcome.txt')).toBe(true);
  expect(files.has('welcome.txt')).toBe(false);
  const plain = installer({
    about: { ...about, names: undefined },
    license: undefined,
    welcome: 'Hi',
  });
  expect([...(await textsOf(plain))]).toEqual([['welcome.txt', 'Hi']]);
});

test('the Store shows the name in each language', () => {
  const store = { name: 'Example.Notes', publisher: 'CN=A', publisherName: 'A' };
  const found = configOf({ installer: { store } });
  if ('wrong' in found) throw new Error(found.wrong);
  const settings = found.value.installer?.store as Parameters<typeof manifestFor>[1];
  const text = manifestFor(about, settings, ['en', 'ja']);
  expect(text).toContain('<DisplayName>ms-resource:name</DisplayName>');
  expect(text).toContain('<Resource Language="en"/><Resource Language="ja"/>');
  const files = textsFor(about, ['en', 'ja']);
  expect([...files.keys()]).toEqual(['Strings/en/Resources.resw', 'Strings/ja/Resources.resw']);
  expect(files.get('Strings/ja/Resources.resw')).toContain('<value>メモ</value>');
  const plain = aboutOf({ ...about, names: undefined });
  expect(textsFor(plain, ['en']).size).toBe(0);
  expect(manifestFor(plain, settings, ['en'])).toContain('<DisplayName>Notes</DisplayName>');
});
