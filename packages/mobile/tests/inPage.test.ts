/** What the page may import. The app itself answers in device.ts. */
import { afterEach, expect, test } from 'bun:test';

import { signInAt } from '../src/inPage';

const BACK = 'io.example.App://signed-in';
const answers = (link: unknown): unknown[][] => {
  const asked: unknown[][] = [];
  Reflect.set(globalThis, 'okeruSignIn', async (...all: unknown[]) => {
    asked.push(all);
    return link;
  });
  return asked;
};
afterEach(() => {
  Reflect.deleteProperty(globalThis, 'okeruSignIn');
});

test('signing in gives the link, and nothing when the person closed it', async () => {
  const asked = answers('io.example.app://signed-in?code=a');
  expect(await signInAt('https://a.example/b', BACK)).toBe('io.example.app://signed-in?code=a');
  expect(asked).toEqual([['https://a.example/b', 'io.example.app']]);
  answers(false);
  expect(await signInAt('https://a.example/b', BACK)).toBeUndefined();
});

test('what cannot lead anywhere is said before anything opens', async () => {
  await expect(signInAt('https://a.example', BACK)).rejects.toThrow('only in the app');
  const asked = answers('');
  await expect(signInAt('/sign-in', BACK)).rejects.toThrow('no address of a page');
  await expect(signInAt('https://a.example', 'https://b.example')).rejects.toThrow('its id');
  await expect(signInAt('https://a.example', '/back')).rejects.toThrow('its id');
  expect(asked).toEqual([]);
});
