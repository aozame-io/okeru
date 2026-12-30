/** ブラウザで動く所の、手書きの検証 */
import { expect, test } from 'bun:test';

import { isMoment, isTexts, tableIn, tableOf } from '../../core/src/shape';
import { aboutOf, WAITING } from '../src/shared/waiting';

test('入れ物でないものは、何も入っていない入れ物として読む', () => {
  [null, undefined, 'a', 1, true].forEach((value) => {
    expect(tableOf(value)).toEqual({});
  });
  expect(tableOf({ a: 1 })).toEqual({ a: 1 });
  [null, undefined, '', '{', 'null', '"a"'].forEach((text) => {
    expect(tableIn(text)).toEqual({});
  });
  expect(tableIn('{"a":1}')).toEqual({ a: 1 });
});

test('文字列の並びと時刻は、中まで見る', () => {
  expect(isTexts(['a', 'b'])).toBe(true);
  expect(isTexts(['a', 1])).toBe(false);
  expect(isTexts('ab')).toBe(false);
  expect([1, Number.NaN, Infinity, '1', null].map(isMoment)).toEqual([
    true,
    false,
    false,
    false,
    false,
  ]);
});

test('送り待ちは、送れるものだけを読む', () => {
  const read = (about: unknown): unknown =>
    aboutOf(new Response(null, { headers: { [WAITING]: JSON.stringify(about) } }));
  const good = { url: 'https://a.example/', method: 'POST', since: 1 };
  expect(read({ ...good, headers: [], credentials: 'include' })).toEqual(good);
  expect(read({ ...good, stopped: 'old' })).toEqual({ ...good, stopped: 'old' });
  expect(read({ ...good, stopped: 422 })).toEqual({ ...good, stopped: 422 });
  expect(read({ ...good, stopped: 'other' })).toEqual(good);
  [{ ...good, url: 1 }, { ...good, method: undefined }, { ...good, since: '1' }, null].forEach(
    (wrong) => {
      expect(read(wrong)).toBeUndefined();
    },
  );
  expect(aboutOf(new Response())).toBeUndefined();
});
