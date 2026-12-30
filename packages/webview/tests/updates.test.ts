/** When the page puts a newer version in by itself. The window that it asks is made up here; `update.ts` tries a real one. */
import { afterEach, beforeEach, expect, test } from 'bun:test';

import type { UpdateState } from '../../pwa/src/page/window';
import type { startUpdates } from '../src/page/updates';

const REAL = globalThis.fetch;
/** What the window says that is there. */
let there: { version: string; tried: boolean } | null = null;
let asked: string[] = [];
let isOver = false;

beforeEach(() => {
  there = null;
  asked = [];
  isOver = false;
  Object.assign(globalThis, {
    PASS: 'pass',
    WINDOW: 'main',
    SYSTEM: 'linux',
    ALLOWED: [],
    location: { href: 'app://localhost/' },
    document: Object.assign(new EventTarget(), { visibilityState: 'visible' }),
    fetch: (address: string) => {
      const name = address.split('/').at(-1) ?? '';
      asked.push(name);
      // Its maker has not said where newer versions are: the page stops looking, and the other tests have their peace
      if (isOver) return Promise.resolve(new Response('', { status: 403 }));
      return Promise.resolve(Response.json(name === 'newer' ? there : null));
    },
  });
});
afterEach(async () => {
  isOver = true;
  const before = looks();
  await until(() => looks() > before);
  await Bun.sleep(5);
  globalThis.fetch = REAL;
  ['PASS', 'WINDOW', 'SYSTEM', 'ALLOWED', 'location', 'document'].forEach((name) => {
    Reflect.deleteProperty(globalThis, name);
  });
});

async function until(isIt: () => boolean, tries = 200): Promise<void> {
  if (isIt()) return;
  if (tries === 0) throw new Error(`it did not come to that: ${asked.join(' ')}`);
  await Bun.sleep(5);
  await until(isIt, tries - 1);
}
const looks = (): number => asked.filter((name) => name === 'newer').length;
/** It has looked again, and done what follows from it. */
async function lookedAgain(): Promise<void> {
  const before = looks();
  await until(() => looks() >= before + 2);
}

let copies = 0;
/** A page that has just opened: `startUpdates()` gives the same one for as long as it is there. */
async function start(): Promise<UpdateState[]> {
  copies += 1;
  const page = (await import(`../src/page/updates?${String(copies)}`)) as {
    startUpdates: typeof startUpdates;
  };
  const states: UpdateState[] = [];
  page.startUpdates({ every: 0.0002, within: 5, reload: () => true }).subscribe((state) => {
    states.push(state);
  });
  await lookedAgain();
  return states;
}

test('one that could not be put in is left to the person, and one that is newer still is put in', async () => {
  const states = await start();
  expect(states).toEqual([{ ready: false, version: undefined, until: undefined }]);

  there = { version: '1.1.0', tried: true };
  await until(() => states.at(-1)?.version === '1.1.0');
  await lookedAgain();
  expect(states.at(-1)).toEqual({ ready: true, version: '1.1.0', until: undefined });
  expect(asked).not.toContain('update');

  there = { version: '1.2.0', tried: false };
  await until(() => states.at(-1)?.version === '1.2.0');
  await until(() => asked.includes('update'));
  const end = states.at(-1)?.until;
  expect(end).toBeInstanceOf(Date);

  // One that is newer still neither puts off the time, nor ends the app a second time
  there = { version: '1.3.0', tried: false };
  await until(() => states.at(-1)?.version === '1.3.0');
  await lookedAgain();
  expect(states.at(-1)?.until).toEqual(end);
  expect(asked.filter((name) => name === 'update')).toHaveLength(1);
});

test('one that could not be put in is tried again once its rest is over', async () => {
  const states = await start();
  there = { version: '1.1.0', tried: true };
  await until(() => states.at(-1)?.version === '1.1.0');
  await lookedAgain();
  // Nothing is new, so nobody hears of it
  expect(states).toHaveLength(2);
  expect(asked).not.toContain('update');
  there = { version: '1.1.0', tried: false };
  await until(() => asked.includes('update'));
  expect(states.at(-1)?.until).toBeInstanceOf(Date);
});
