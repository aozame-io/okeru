/** The files that make an app of a Mac. No Mac reads them here, so what they have to be is written down. */
import { expect, test } from 'bun:test';

import { icnsOf, plistFor } from '../src/macApp';
import { aboutOf } from '../src/model/about';

test('the app says its name, and which files it opens', () => {
  const about = aboutOf({
    id: 'io.example.a',
    name: 'A & B',
    program: 'a-b',
    version: '1.2.3',
    kinds: [
      { type: 'text/x-a', endings: ['a', 'b'] },
      { type: 'text/x-c', endings: ['c'] },
    ],
    links: [{ scheme: 'notes', page: '/%s' }],
    allow: [],
  });
  const text = plistFor(about, { short: 'A & B' });
  expect(text).toContain('<key>CFBundleName</key><string>A &amp; B</string>');
  expect(text).toContain('<key>CFBundleExecutable</key><string>a-b</string>');
  expect(text).toContain(
    '<key>CFBundleTypeExtensions</key><array><string>a</string><string>b</string></array>',
  );
  expect(text).toContain('<key>CFBundleURLSchemes</key><array><string>notes</string></array>');
  expect(text).toContain('<key>CFBundleTypeExtensions</key><array><string>c</string></array>');
});

test('the menu of a file has the entries of the app', () => {
  const about = aboutOf({
    id: 'io.example.a',
    name: 'A',
    program: 'a',
    version: '1.2.3',
    kinds: [],
    allow: [],
    fileMenu: [{ name: 'Cut/join', url: '/cut', files: ['png', 'memo'] }],
  });
  const types = new Map([
    ['png', 'public.png'],
    ['memo', 'dyn.age81a5dzq7y066dbtf0g82peqf4a'],
  ]);
  const text = plistFor(about, { short: 'A', types });
  expect(text).toContain('<key>NSMenuItem</key><dict><key>default</key><string>Cut\u{2215}join<');
  expect(text).toContain(
    '<key>NSSendFileTypes</key><array><string>public.png</string><string>io.example.a.memo</string></array>',
  );
  expect(text).toContain('<key>NSUserData</key><string>0</string>');
  expect(text).toContain('<key>UTTypeIdentifier</key><string>io.example.a.memo</string>');
});

test('the icon file has the pictures of the sizes that a Mac knows', () => {
  const file = Buffer.from(
    icnsOf(
      new Map([
        [192, new Uint8Array(5)],
        [512, new Uint8Array([1, 2, 3])],
      ]),
    ),
  );
  expect(file.toString('latin1', 0, 4)).toBe('icns');
  expect(file.readUInt32BE(4)).toBe(file.length);
  expect(file.toString('latin1', 8, 12)).toBe('ic09');
  expect(file.readUInt32BE(12)).toBe(11);
  expect([...file.subarray(16)]).toEqual([1, 2, 3]);
});
