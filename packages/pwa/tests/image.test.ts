/** 画像の大きさの読み取り。間違えると、正しい manifest を直すように言ったり、間違いを見逃したりする */
import { expect, test } from 'bun:test';
import { join } from 'node:path';

import { square } from '../../mobile/tests/square';
import { sizeOf } from '../src/image';

const letters = (text: string): number[] => [...new TextEncoder().encode(text)];
/** WebP の入れ物。中の種類ごとに、大きさの書き方が違う */
const webp = (kind: string, ...body: readonly number[]): Uint8Array =>
  new Uint8Array([...letters('RIFF'), 0, 0, 0, 0, ...letters(`WEBP${kind}`), 0, 0, 0, 0, ...body]);

test('本物の画像の大きさを読む', async () => {
  const names = ['half.webp', 'print.jpg', 'turned.jpg'];
  const sizes = await Promise.all(
    names.map(async (name) =>
      sizeOf(await Bun.file(join(import.meta.dir, 'pictures', name)).bytes()),
    ),
  );
  expect(sizes).toEqual(names.map(() => ({ width: 600, height: 600 })));
  expect(sizeOf(square(64))).toEqual({ width: 64, height: 64 });
});

test('WebP は、3 種類の書き方のどれでも読む', () => {
  // 1 を引いた幅と高さが、3 バイトずつ
  const extended = webp('VP8X', 0, 0, 0, 0, 0xff, 0x03, 0, 0x57, 0x02, 0x01);
  expect(sizeOf(extended)).toEqual({ width: 1024, height: 66_136 });
  // 1 を引いた幅と高さが、14 ビットずつ
  const bits = (799 | (599 << 14)) >>> 0;
  const lossless = webp(
    'VP8L',
    0x2f,
    ...[0, 8, 16, 24].map((by) => (bits >>> by) & 0xff),
    0,
    0,
    0,
    0,
    0,
  );
  expect(sizeOf(lossless)).toEqual({ width: 800, height: 600 });
  // 上の 2 ビットは拡大の印で、大きさではない
  const lossy = webp('VP8 ', 0, 0, 0, 0x9d, 0x01, 0x2a, 0x20, 0x43, 0x58, 0x82);
  expect(sizeOf(lossy)).toEqual({ width: 800, height: 600 });
  expect(sizeOf(webp('ALPH', ...Array.from({ length: 10 }, () => 0)))).toBeUndefined();
});

test('JPEG は、大きさでない部分を飛ばして読む', () => {
  const jpeg = (...parts: readonly number[]): Uint8Array => new Uint8Array([0xff, 0xd8, ...parts]);
  const frame = [0, 17, 8, 0x02, 0x58, 0x03, 0x20, 3, 0, 0, 0];
  // C4（ハフマン表）は、番号は近いが大きさを持たない
  const table = [0xff, 0xc4, 0, 9, 8, 0, 1, 0, 1, 0, 0];
  [0xc0, 0xc2].forEach((kind) => {
    expect(sizeOf(jpeg(...table, 0xff, kind, ...frame))).toEqual({ width: 800, height: 600 });
  });
  expect(sizeOf(jpeg(...table))).toBeUndefined();
});

test('途中で切れたものや、ほかの形は、読めないと答える', async () => {
  const whole = await Promise.all(
    ['half.webp', 'print.jpg'].map((name) =>
      Bun.file(join(import.meta.dir, 'pictures', name)).bytes(),
    ),
  );
  [square(64), ...whole].forEach((bytes) => {
    Array.from({ length: 24 }, (_, length) => bytes.subarray(0, length)).forEach((part) => {
      expect(sizeOf(part)).toBeUndefined();
    });
  });
  const others = await Promise.all(
    ['half.gif', 'half.avif'].map((name) =>
      Bun.file(join(import.meta.dir, 'pictures', name)).bytes(),
    ),
  );
  expect(others.map(sizeOf)).toEqual([undefined, undefined]);
});
