import { afterAll, beforeAll, expect, test } from 'bun:test';

import type { between as Between, SystemLoad, watchLoad as WatchLoad } from '../src/page/load';

// It reads what the window writes before it, so it is imported once that is there
let between: typeof Between;
let watchLoad: typeof WatchLoad;

const count = (used: number, total: number) => ({
  cpu: { used, total },
  memory: { used: 4, total: 16 },
  disk: { used: 300, total: 1000 },
});

test('the processors are as busy as they were between the two counts', () => {
  expect(between(count(100, 1000), count(150, 1200))).toEqual({
    cpu: 0.25,
    memory: { used: 4, total: 16 },
    disk: { used: 300, total: 1000 },
  });
  // Nothing was counted in between, and a count that begins again
  expect(between(count(100, 1000), count(100, 1000)).cpu).toBe(0);
  expect(between(count(100, 1000), count(5, 10)).cpu).toBe(0);
  expect(between(count(100, 1000), count(50, 1100)).cpu).toBe(0);
});

const { fetch: realFetch } = globalThis;
const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
let asked = 0;
let isSeen = true;
const show = (state: string): void => {
  page.visibilityState = state;
  page.dispatchEvent(new Event('visibilitychange'));
};
beforeAll(async () => {
  Object.assign(globalThis, {
    PASS: 'word',
    WINDOW: 'WindowId(1)',
    SYSTEM: 'linux',
    ALLOWED: ['load'],
    OVERLAY: false,
    LINKED: true,
    ERRORS: false,
    document: page,
    location: { href: 'app://localhost/' },
  });
  globalThis.fetch = Object.assign(
    () => {
      asked += 1;
      return Promise.resolve(Response.json(isSeen ? count(asked * 10, asked * 100) : null));
    },
    { preconnect: () => undefined },
  );
  ({ between, watchLoad } = await import('../src/page/load'));
});
afterAll(() => {
  globalThis.fetch = realFetch;
  Object.assign(globalThis, { ALLOWED: [] });
  Reflect.deleteProperty(globalThis, 'document');
  Reflect.deleteProperty(globalThis, 'location');
});

test('a page that is hidden asks nothing, and one that has ended neither', async () => {
  const told: SystemLoad[] = [];
  // Less than it takes is taken as the least
  const end = watchLoad((load) => void told.push(load), 1);
  await Bun.sleep(700);
  expect(told.map(({ cpu }) => cpu)).toEqual([0.1]);
  expect(asked).toBe(2);
  show('hidden');
  await Bun.sleep(1200);
  expect(asked).toBe(2);
  show('visible');
  await Bun.sleep(700);
  expect(told).toHaveLength(2);
  end();
  const last = asked;
  show('visible');
  await Bun.sleep(1200);
  expect(asked).toBe(last);
});

test('a window that is not seen tells nothing, and goes on when it is seen', async () => {
  const told: SystemLoad[] = [];
  isSeen = false;
  const end = watchLoad((load) => void told.push(load), 1000);
  await Bun.sleep(1200);
  expect(told).toEqual([]);
  isSeen = true;
  await Bun.sleep(1700);
  expect(told).toHaveLength(1);
  end();
});
