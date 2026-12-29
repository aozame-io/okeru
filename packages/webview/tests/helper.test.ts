/** What a helper has to be. In its real window it is tried by helper.ts. */
import { expect, test } from 'bun:test';

import { isForApple } from '../src/helper';

const [APPLE, INTEL] = [0x01_00_00_0c, 0x01_00_00_07];
/** As `lipo` lays them: the mark, how many there are, and each. All of it is in big-endian order. */
function several(...numbers: number[]): Uint8Array {
  const file = Buffer.alloc(200);
  file.writeUInt32BE(0xca_fe_ba_be, 0);
  file.writeUInt32BE(numbers.length, 4);
  numbers.forEach((number, at) => {
    file.writeUInt32BE(number, 8 + at * 20);
  });
  return file;
}
function one(number: number): Uint8Array {
  const file = Buffer.alloc(32);
  file.writeUInt32LE(0xfe_ed_fa_cf, 0);
  file.writeUInt32LE(number, 4);
  return file;
}

test('it is known whether a program runs on Macs with Apple silicon', () => {
  expect([one(APPLE), several(APPLE), several(INTEL, APPLE)].map(isForApple)).toEqual([
    true,
    true,
    true,
  ]);
  // It may lie anywhere in the memory that it was read into
  expect(isForApple(Buffer.concat([Buffer.from('else'), one(APPLE)]).subarray(4))).toBe(true);
  // A class of Java begins like several programs
  const java = Buffer.from('cafebabe000000410000', 'hex');
  const others = [one(INTEL), several(INTEL), java, Buffer.from('#!/bin/sh and more'), Buffer.of()];
  expect(others.map(isForApple)).toEqual(others.map(() => false));
});
