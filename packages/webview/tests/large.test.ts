/** A large file comes in several parts, and never as some of one file and some of another. */
import { expect, test } from 'bun:test';

import { inParts, type Range } from '../src/page/large';

const PART = 1024 * 1024;
type Stored = { bytes: Uint8Array<ArrayBuffer>; state: string; size?: number };
/** The window, for a file that `at` gives as it is by then. */
const reader = (at: (count: number) => Stored) => {
  const asked: Range[] = [];
  const read = (range: Range): Promise<Response> => {
    const { bytes, state, size = bytes.length } = at(asked.push(range));
    const { from, length } = range;
    const part = bytes.slice(from, length === null ? undefined : from + length);
    return Promise.resolve(
      new Response(part, { headers: { 'x-size': String(size), 'x-state': state } }),
    );
  };
  return { asked, read };
};
const filled = (size: number, seed = 0): Uint8Array<ArrayBuffer> =>
  Uint8Array.from({ length: size }, (_, at) => (at * 7 + (at >> 12) + seed) % 251);

test('all of it comes, whatever its size', async () => {
  await [0, 5, PART - 1, PART, PART + 1, 4 * PART, 6 * PART + 9].reduce(async (before, size) => {
    await before;
    const bytes = filled(size);
    const { read } = reader(() => ({ bytes, state: 'a' }));
    const got = await inParts(read);
    expect(Bun.hash(got.bytes)).toBe(Bun.hash(bytes));
    expect(got.bytes.length).toBe(size);
  }, Promise.resolve());
});

test('a small one is asked for once', async () => {
  const { asked, read } = reader(() => ({ bytes: filled(10), state: 'a' }));
  await inParts(read);
  expect(asked).toEqual([{ from: 0, length: PART }]);
});

test('a part of it can be asked for', async () => {
  const bytes = filled(5 * PART);
  const { read } = reader(() => ({ bytes, state: 'a' }));
  const part = await inParts(read, { from: 11, length: 3 * PART });
  expect(Bun.hash(part.bytes)).toBe(Bun.hash(bytes.slice(11, 11 + 3 * PART)));
  const rest = await inParts(read, { from: PART, length: null });
  expect(Bun.hash(rest.bytes)).toBe(Bun.hash(bytes.slice(PART)));
  const none = await inParts(read, { from: 6 * PART, length: 4 });
  expect(none.bytes.length).toBe(0);
});

test('a file that is written meanwhile is read anew, all at once', async () => {
  const [old, young] = [filled(6 * PART), filled(6 * PART, 3)];
  const { asked, read } = reader((count) =>
    count < 4 ? { bytes: old, state: 'a' } : { bytes: young, state: 'b' },
  );
  const { bytes, first } = await inParts(read);
  expect(Bun.hash(bytes)).toBe(Bun.hash(young));
  expect(first.headers.get('x-state')).toBe('b');
  expect(asked.at(-1)).toEqual({ from: 0, length: null });
});

test('one that says to be empty comes, too', async () => {
  const bytes = filled(3 * PART);
  const { read } = reader(() => ({ bytes, state: 'a', size: 0 }));
  const all = await inParts(read);
  expect(Bun.hash(all.bytes)).toBe(Bun.hash(bytes));
});
