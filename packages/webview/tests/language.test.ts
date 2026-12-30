/** The window goes on in the language that the page has set. */
import { afterAll, beforeAll, expect, test } from 'bun:test';

import { asks, beginAsking, endAsking, wanted } from './asking';

beforeAll(beginAsking);
afterAll(endAsking);

test('the window hears in which language the page goes on, once it sets one', async () => {
  const { questionFor } = await import('../src/page/files');
  const { listenForLanguage } = await import('../src/page/language');
  const documentElement = { lang: 'zh-Hant-TW' };
  let change: (changes: { target: unknown }[]) => void = () => undefined;
  Object.assign(document, { documentElement });
  Object.assign(globalThis, {
    MutationObserver: class {
      constructor(listener: typeof change) {
        change = listener;
      }
      observe = (): void => undefined;
    },
  });
  expect(
    await asks(async () => {
      listenForLanguage();
      change([{ target: {} }]);
      await questionFor('a.txt').catch(() => undefined);
      change([{ target: {} }, { target: documentElement }]);
      await Bun.sleep(1);
    }),
  ).toEqual(wanted('changed', 'language'));
  Reflect.deleteProperty(globalThis, 'MutationObserver');
});
