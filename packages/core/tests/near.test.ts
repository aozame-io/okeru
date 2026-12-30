import { expect, test } from 'bun:test';

import { didYouMean, nearest } from '../src/near';

const all = ['notifications', 'dist', 'installer', 'usb', 'tray'];

test.each([
  ['notification', 'notifications'],
  ['dsit', 'dist'],
  ['Dist', 'dist'],
  ['instaler', 'installer'],
  ['ubs', 'usb'],
])('%s は %s の書き間違い', (word, meant) => {
  expect(nearest(word, all)).toBe(meant);
});

test.each(['build', 'camera', '', 'my-app'])('%s に近い物は無い', (word) => {
  expect(nearest(word, all)).toBeUndefined();
  expect(didYouMean(word, all)).toBe('');
});
