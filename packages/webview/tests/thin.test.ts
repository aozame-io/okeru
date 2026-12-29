/** The part of a window for one kind of Mac. The real one is opened in install.ts, on a Mac. */
import { expect, test } from 'bun:test';

import { cpusOf, thin } from '../src/thin';

/** As `lipo` lays them: the mark, how many there are, and where each lies. All of it is in big-endian order. */
function both(parts: readonly { number: number; text: string }[]): Uint8Array {
  const file = Buffer.alloc(200);
  file.writeUInt32BE(0xca_fe_ba_be, 0);
  file.writeUInt32BE(parts.length, 4);
  parts.forEach(({ number, text }, at) => {
    const place = 100 + at * 50;
    [number, 0, place, text.length, 14].forEach((value, field) => {
      file.writeUInt32BE(value, 8 + at * 20 + field * 4);
    });
    file.write(text, place);
  });
  return file;
}
const ARM = { number: 0x01_00_00_0c, text: 'for Apple silicon' };
const INTEL = { number: 0x01_00_00_07, text: 'for Intel' };

test('only the part for one kind is left', () => {
  const file = both([INTEL, ARM]);
  expect(Buffer.from(thin(file, 'arm64')).toString()).toBe(ARM.text);
  expect(Buffer.from(thin(file, 'x64')).toString()).toBe(INTEL.text);
  // It may lie anywhere in the memory that it was read into
  const among = Buffer.concat([Buffer.from('else'), file]).subarray(4);
  expect(Buffer.from(thin(among, 'arm64')).toString()).toBe(ARM.text);
});

test('a window without that part is not made into an app', () => {
  expect(() => thin(both([ARM]), 'x64')).toThrow('no part for x64');
  expect(() => thin(Buffer.from('a program for one'), 'arm64')).toThrow('both kinds');
});

test('it is known on which Macs a program runs', () => {
  const one = Buffer.alloc(32);
  one.writeUInt32LE(0xfe_ed_fa_cf, 0);
  one.writeUInt32LE(ARM.number, 4);
  expect(cpusOf(one)).toEqual(['arm64']);
  expect(cpusOf(both([INTEL, ARM]))).toEqual(['arm64', 'x64']);
  expect(cpusOf(Buffer.from('#!/bin/sh and more'))).toEqual([]);
  expect(cpusOf(Buffer.from('no'))).toEqual([]);
});
