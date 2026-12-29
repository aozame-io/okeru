/** What a page may say to the test that opened it. Any script in that page can say it. */
import { expect, test } from 'bun:test';

import { Done, heard, Next } from '../src/model/heard';

test('what the page says is looked at before it is used', () => {
  const [id, load] = [crypto.randomUUID(), crypto.randomUUID()];
  expect(heard(Next, { id, load })).toMatchObject({ id, load });
  expect(() => heard(Next, { id: '__proto__', load })).toThrow('never says: `id`');
  expect(() => heard(Next, 'next')).toThrow('it has to be an object');
});

test('a function of a test may give anything, also nothing', () => {
  expect(heard(Done, { number: 1, value: { any: [null] } }).value).toEqual({ any: [null] });
  expect(heard(Done, { number: 1 }).value).toBeUndefined();
  expect(() => heard(Done, { number: 0 })).toThrow('`number`: it is 0');
});
