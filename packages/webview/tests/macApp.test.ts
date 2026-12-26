/** The files that make an app of a Mac. No Mac reads them here, so what they have to be is written down. */
import { expect, test } from 'bun:test';

import { icnsOf, plistFor } from '../src/macApp';

test('the app says its name, and which files it opens', () => {
  const manifest = {
    name: 'A & B',
    file_handlers: [{ accept: { 'text/x-a': ['.a', '.b'], 'text/x-c': '.c' } }],
  };
  const text = plistFor(manifest, { id: 'io.example.a', version: '1.2.3', program: 'a-b' });
  expect(text).toContain('<key>CFBundleName</key><string>A &amp; B</string>');
  expect(text).toContain('<key>CFBundleExecutable</key><string>a-b</string>');
  expect(text).toContain(
    '<key>CFBundleTypeExtensions</key><array><string>a</string><string>b</string></array>',
  );
  expect(text).toContain('<key>CFBundleTypeExtensions</key><array><string>c</string></array>');
});

test('the icon file has the pictures of the sizes that a Mac knows', () => {
  const file = Buffer.from(
    icnsOf(
      new Map([
        ['192x192', new Uint8Array(5)],
        ['512x512', new Uint8Array([1, 2, 3])],
      ]),
    ),
  );
  expect(file.toString('latin1', 0, 4)).toBe('icns');
  expect(file.readUInt32BE(4)).toBe(file.length);
  expect(file.toString('latin1', 8, 12)).toBe('ic09');
  expect(file.readUInt32BE(12)).toBe(11);
  expect([...file.subarray(16)]).toEqual([1, 2, 3]);
});
