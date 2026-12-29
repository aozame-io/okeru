import { expect, test } from 'bun:test';

import { manifestFrom, tagsFrom, versionsFrom } from '../scripts/releaseRead';

test('package.json は、名前と版が読めなければ止める', () => {
  const mine = { name: '@okeru/pwa', version: '0.1.0', files: ['dist'] };
  const found: unknown = manifestFrom(mine, 'packages/pwa');
  expect(found).toEqual({ ...mine, private: false });
  [
    {},
    null,
    { name: 'a' },
    { name: 'a b', version: '1' },
    { name: 'a', version: 1 },
    { name: 'a', version: '1', files: 'dist' },
  ].forEach((wrong) => {
    expect(() => manifestFrom(wrong, 'packages/a')).toThrow('packages/a');
  });
});

test('npm の返事が読めなければ、出ていないことにせず止める', () => {
  expect(versionsFrom({ versions: { '0.1.0': {} } })).toEqual(['0.1.0']);
  expect(tagsFrom({ latest: '0.1.0', alpha: '0.1.0-alpha.1', other: 1 })).toEqual({
    latest: '0.1.0',
    alpha: '0.1.0-alpha.1',
  });
  [{}, null, 'a', { versions: null }].forEach((wrong) => {
    expect(() => versionsFrom(wrong)).toThrow('versions');
    expect(() => tagsFrom(wrong)).toThrow('latest');
  });
});
