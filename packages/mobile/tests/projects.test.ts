/** What the projects say of the app: the numbers, the names, what is asked for, and the icons. */
import { describe, expect, test } from 'bun:test';

import { parse } from 'valibot';

import { AppName, Names, Reason } from '../../core/src/model/app';
import { WhyUsed } from '../../core/src/model/localized';
import { readPng, writePng } from '../../core/src/picture/png';
import { square } from '../../core/tests/square';
import { androidIdOf, codeOf, manifestOf, valuesOf, written } from '../src/android';
import { withScript } from '../src/files';
import { androidIcon, appleIcon, isLight, pictureOf } from '../src/icon';
import { infoOf, stringsOf } from '../src/ios';
import { AppId, Language, StoreVersion } from '../src/model/names';
import { projectOf } from '../src/xcode';

const appId = (text: string): AppId => parse(AppId, text);
const versionOf = (text: string): StoreVersion => parse(StoreVersion, text);

describe('what the projects say', () => {
  test('the number for Google Play goes up with the version', () => {
    const codes = ['0.0.0', '0.0.1', '0.1.0', '1.0.0', '1.2.3-beta.1', '1.10.0', '26.1'].map(
      (version) => Number(codeOf({ version: versionOf(version), build: undefined })),
    );
    expect(codes).toEqual([1, 1, 1000, 1_000_000, 1_002_003, 1_010_000, 26_001_000]);
  });

  test('an id with a - has a _ on Android', () => {
    expect(String(androidIdOf(appId('io.example.my-app')))).toBe('io.example.my_app');
    expect(() => androidIdOf(appId('io.1example.app'))).toThrow('begin with a letter');
  });

  test('letters with a meaning of their own are written so that they are seen', () => {
    expect(written(`it's "a" & <b>\\n`)).toBe(String.raw`it\'s \"a\" &amp; &lt;b&gt;\\n`);
    expect(written('@me')).toBe(String.raw`\@me`);
    expect(written('?')).toBe(String.raw`\?`);
  });

  test('only what is allowed is asked for', () => {
    const bare = manifestOf({ id: appId('io.example.My-app'), allow: {}, orientation: undefined });
    // Browsers write the start of a link in small letters
    expect(bare).toContain('android:scheme="io.example.my-app"');
    expect(bare.match(/uses-permission[^>]*/gu)).toEqual([
      'uses-permission android:name="android.permission.INTERNET" /',
    ]);
    expect(bare).not.toContain('screenOrientation');
    const more = manifestOf({
      id: appId('io.example.app'),
      allow: { camera: parse(Reason, '') },
      orientation: 'portrait-primary',
    });
    expect(more).toContain('android.permission.CAMERA');
    expect(more).toContain('android:screenOrientation="sensorPortrait"');
  });

  const said = {
    id: appId('io.example.app'),
    name: 'My app',
    short: 'My',
    shorts: {},
    version: versionOf('1.2'),
    build: undefined,
    lang: undefined,
    background: [0, 0, 0],
    team: undefined,
    devices: ['iphone', 'ipad'],
    icon: readPng(square(16)),
    page: '',
  } as unknown as Parameters<typeof infoOf>[0];

  test('an iPhone keeps to one side, and an iPad does not', () => {
    const info = infoOf({
      ...said,
      allow: { location: parse(Reason, '') },
      orientation: 'landscape',
    });
    expect(info).toMatchObject({
      CFBundleShortVersionString: '1.2.0',
      CFBundleVersion: '1.2.0',
      NSLocationWhenInUseUsageDescription: 'My app: location',
      UISupportedInterfaceOrientations: [
        'UIInterfaceOrientationLandscapeLeft',
        'UIInterfaceOrientationLandscapeRight',
      ],
    });
    expect(Reflect.get(info as object, 'UISupportedInterfaceOrientations~ipad')).toHaveLength(4);
    expect(info).not.toHaveProperty('NSCameraUsageDescription');
  });

  test('the project of Xcode names nothing that is not in it', () => {
    const project = projectOf({ ...said, devices: ['ipad'] });
    const text = JSON.stringify(project);
    const { objects } = project as { objects: Record<string, object> };
    const named = new Set(text.match(/\b[\dA-F]{24}\b/gu));
    expect([...named].filter((one) => !(one in objects))).toEqual([]);
    expect(text).toContain('"TARGETED_DEVICE_FAMILY":"2"');
  });

  test('the name and the reasons are in each language, and in English for all others', () => {
    const reason = { ja: '近くの店を探すため', en: 'To find shops' };
    const app = {
      ...said,
      lang: parse(Language, 'ja'),
      short: parse(AppName, 'メモ'),
      shorts: parse(Names, { en: 'Notes', 'zh-Hant': '筆記' }),
      allow: { location: parse(WhyUsed, reason) },
      orientation: undefined,
    };
    const { region, strings } = stringsOf(app);
    expect([region, [...strings.keys()].toSorted()]).toEqual([
      'en',
      ['en', 'ja', 'zh-Hant'].map((folder) => `${folder}.lproj/InfoPlist.strings`),
    ]);
    expect(strings.get('ja.lproj/InfoPlist.strings')).toContain('"CFBundleDisplayName" = "メモ";');
    expect(strings.get('zh-Hant.lproj/InfoPlist.strings')).toContain('"To find shops"');
    expect(infoOf(app)).toMatchObject({
      CFBundleDevelopmentRegion: 'en',
      CFBundleDisplayName: 'Notes',
      NSLocationWhenInUseUsageDescription: 'To find shops',
    });
    const project = JSON.stringify(projectOf(app, [...strings.keys()]));
    expect(project).toContain('"knownRegions":["en","Base","ja","zh-Hant"]');
    expect(project).toContain('PBXVariantGroup');
    expect(JSON.stringify(projectOf(app))).not.toContain('PBXVariantGroup');
    const values = valuesOf(app);
    expect(values['values/values.xml']).toContain('<string name="name">Notes</string>');
    expect(values['values-b+ja/values.xml']).toContain('<string name="name">メモ</string>');
    expect(values['values-b+zh+Hant/values.xml']).toContain('筆記');
    expect(Object.keys(valuesOf({ ...app, shorts: {} })).join(' ')).not.toContain('values-b+');
  });
});

describe('icons', () => {
  test('are whole squares without clear parts, of the size that each system wants', () => {
    const picture = pictureOf(square(64, true), 'a.png');
    const all = [appleIcon(picture, [1, 2, 3]), androidIcon(picture, [1, 2, 3])].map(readPng);
    expect(all.map(({ width, height }) => [width, height])).toEqual([
      [1024, 1024],
      [432, 432],
    ]);
    all.forEach(({ dots }) => {
      expect([...dots.subarray(0, 4)]).toEqual([1, 2, 3, 255]);
      expect(dots.every((dot, at) => at % 4 !== 3 || dot === 255)).toBe(true);
    });
  });

  test('a picture has to be square', () => {
    const wide = writePng({ width: 2, height: 1, dots: new Uint8Array(8).fill(255) });
    expect(() => pictureOf(wide, 'a.png')).toThrow('a.png, which is 2x1');
    expect(() => pictureOf(new Uint8Array(3), 'a.png')).toThrow('it is not a PNG');
  });

  test('what is drawn on a light ground is dark', () => {
    expect(
      [
        [255, 255, 255],
        [255, 204, 0],
        [0, 0, 0],
        [20, 60, 160],
      ].map(isLight),
    ).toEqual([true, true, false, false]);
  });
});

test('the script comes before all others of a page', () => {
  const script = '<script src="/~okeru/page.js"></script>';
  const pages = [
    [
      '<!doctype html><html><head lang="a"><script></script>',
      '<!doctype html><html><head lang="a">',
    ],
    ['<!-- a --> <!DOCTYPE html>\n<script></script>', '<!-- a --> <!DOCTYPE html>'],
    ['<header>a</header>', ''],
    ['<!-- before <head> --><head><script></script>', '<!-- before <head> --><head>'],
    ['<script>"<head>"</script><p>', ''],
  ];
  pages.forEach(([page = '', start = '']) => {
    expect(withScript(page)).toBe(`${start}${script}${page.slice(start.length)}`);
  });
});
