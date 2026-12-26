/** What is put into the window for Windows, read back as Windows does. That Windows itself finds it is tried in window.ts. */
import { expect, test } from 'bun:test';

import { dressed, numbersOf } from '../src/exe';

/** The smallest program that has all that is looked at: one section, and room for another. */
function program(): Buffer {
  const file = Buffer.alloc(0x4_00);
  file.writeUInt32LE(0x80, 0x3c);
  file.write('PE\0\0', 0x80, 'latin1');
  file.writeUInt16LE(1, 0x86);
  file.writeUInt16LE(240, 0x94);
  const options = 0x98;
  file.writeUInt16LE(0x2_0b, options);
  file.writeUInt32LE(0x10_00, options + 32);
  file.writeUInt32LE(0x2_00, options + 36);
  file.write('.text\0\0\0', options + 240, 'latin1');
  file.writeUInt32LE(0x10_01, options + 240 + 8);
  file.writeUInt32LE(0x10_00, options + 240 + 12);
  return file;
}
const said = { name: 'メモ', program: 'memo', version: '1.2.3-beta.4' };
const icons = new Map([
  [16, Buffer.from('small')],
  [256, Buffer.from('large one')],
  [512, Buffer.from('too large')],
]);

/** Every leaf by its kind and number. */
function found(file: Buffer): Map<string, Buffer> {
  const options = 0x98;
  const address = file.readUInt32LE(options + 112 + 16);
  const head = options + 240 + 40;
  expect(file.toString('latin1', head, head + 5)).toBe('.rsrc');
  expect(file.readUInt32LE(head + 12)).toBe(address);
  const section = file.subarray(file.readUInt32LE(head + 20));
  const lines = (at: number): [number, number][] =>
    Array.from({ length: section.readUInt16LE(at + 14) }, (_, index) => [
      section.readUInt32LE(at + 16 + index * 8),
      section.readUInt32LE(at + 20 + index * 8) % 0x80_00_00_00,
    ]);
  const leaves = lines(0).flatMap(([kind, numbers]) =>
    lines(numbers).flatMap(([number, languages]) =>
      lines(languages).map(([, data]): [string, Buffer] => {
        const start = section.readUInt32LE(data) - address;
        const length = section.readUInt32LE(data + 4);
        return [`${String(kind)}/${String(number)}`, section.subarray(start, start + length)];
      }),
    ),
  );
  return new Map(leaves);
}

test('the icon, the version and the manifest are found in the program', () => {
  const file = Buffer.from(dressed(program(), said, icons));
  expect(file.length % 0x2_00).toBe(0);
  expect(file.readUInt16LE(0x86)).toBe(2);
  // Behind all that was there, at a whole step
  expect(file.readUInt32LE(0x98 + 112 + 16)).toBe(0x30_00);
  const all = found(file);
  expect([...all.keys()]).toEqual(['3/1', '3/2', '14/1', '16/1', '24/1']);
  expect(all.get('3/1')?.toString()).toBe('small');
  expect(all.get('3/2')?.toString()).toBe('large one');
  const group = all.get('14/1');
  expect([group?.readUInt16LE(4), group?.[6], group?.[20]]).toEqual([2, 16, 0]);
  expect(all.get('16/1')?.toString('utf16le')).toContain('メモ');
  expect(all.get('16/1')?.toString('utf16le')).toContain('1.2.3-beta.4');
  expect(all.get('24/1')?.toString()).toContain('PerMonitorV2');
});

test('an app without a picture has no icon, and nothing is put in twice', () => {
  const file = Buffer.from(dressed(program(), said, new Map()));
  expect([...found(file).keys()]).toEqual(['16/1', '24/1']);
  expect(() => dressed(file, said, icons)).toThrow('already');
  expect(() => dressed(Buffer.alloc(100), said, icons)).toThrow('no program');
});

test('a version in four numbers', () => {
  expect(numbersOf('1.2.3-beta.4')).toEqual([1, 2, 3, 0]);
  expect(numbersOf('next')).toEqual([0, 0, 0, 0]);
  expect(numbersOf('70000.1.2')).toEqual([65_535, 1, 2, 0]);
});
