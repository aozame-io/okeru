/** What the window answers is looked at before the page gets it. */
import { expect, test } from 'bun:test';

import {
  allGivenIn,
  givenIn,
  isYes,
  permissionIn,
  reasonIn,
  textIn,
  textsIn,
  wayIn,
} from '../src/page/given';
import messages from './messages.json';

const { given } = messages;
const answer = (value: unknown): Response => Response.json(value);
const FORM = 'the window has given an answer of another form';

test('what is of its form is given on', async () => {
  const all: unknown[] = await allGivenIn(answer([given]));
  expect([...all, await givenIn(answer(given))]).toEqual([given, given]);
  expect(await allGivenIn(answer([]))).toEqual([]);
  expect(await textsIn(answer(['key-a']))).toEqual(['key-a']);
  expect(await wayIn(answer(null))).toBeNull();
  expect(await wayIn(answer(['a', 'b']))).toEqual(['a', 'b']);
  expect(await textIn(answer(''))).toBe('');
  expect(await reasonIn(answer('frozen'))).toBe('frozen');
  expect(await reasonIn(answer(null))).toBeUndefined();
  expect(await reasonIn(answer('other'))).toBeUndefined();
  expect(await isYes(answer(true))).toBe(true);
  expect(await isYes(answer('true'))).toBe(false);
  expect(['"granted"', '"denied"', '"default"', '', '"other"'].map(permissionIn)).toEqual([
    'granted',
    'denied',
    'default',
    'default',
    'default',
  ]);
});

test('what is not is an error, and not a file without a name', async () => {
  const wrong = [
    givenIn(answer({ ...given, number: '1' })),
    givenIn(answer({ ...given, number: 1.5 })),
    givenIn(answer({ number: 1 })),
    givenIn(answer(null)),
    allGivenIn(answer(given)),
    allGivenIn(answer([given, {}])),
    textsIn(answer([1])),
    wayIn(answer('a')),
    textIn(answer(null)),
  ];
  const all = await Promise.allSettled(wrong);
  expect(all.map((one) => (one.status === 'rejected' ? String(one.reason) : 'taken'))).toEqual(
    wrong.map(() => `TypeError: ${FORM}`),
  );
});
