/** サイトの英語のページが、日本語の人を日本語のページへ送ること */
import { expect, test } from 'bun:test';

import { LANGUAGE_KEY, openFirstLanguage } from '../site/firstLanguage';

const ORIGIN = 'https://example.com';

/** 送られた先と、覚えた言語 */
function open(
  languages: string[],
  { chosen, referrer = '' }: { chosen?: string; referrer?: string } = {},
): { to: string | undefined; kept: string | undefined } {
  const stored = new Map(chosen === undefined ? [] : [[LANGUAGE_KEY, chosen]]);
  let to: string | undefined;
  openFirstLanguage(
    {
      location: {
        origin: ORIGIN,
        pathname: '/okeru/offline',
        search: '?a',
        hash: '#b',
        replace: (url) => {
          to = String(url);
        },
      },
      document: { referrer },
      navigator: { languages },
      localStorage: {
        getItem: (key) => stored.get(key) ?? null,
        setItem: (key, value) => {
          stored.set(key, value);
        },
      },
    },
    '/okeru/',
    LANGUAGE_KEY,
  );
  return { to, kept: stored.get(LANGUAGE_KEY) };
}

test('先に出てくる方の言語にする', () => {
  expect(open(['fr', 'ja-JP', 'en']).to).toBe('/okeru/ja/offline?a#b');
  expect(open(['en-US', 'ja']).to).toBeUndefined();
  expect(open(['fr']).to).toBeUndefined();
});

test('選んだ言語が、ブラウザの言語より先', () => {
  expect(open(['ja'], { chosen: 'root' }).to).toBeUndefined();
  expect(open(['en'], { chosen: 'ja' }).to).toBe('/okeru/ja/offline?a#b');
});

test('日本語のページから英語を開いたら、英語を選んだことになる', () => {
  expect(open(['ja'], { referrer: `${ORIGIN}/okeru/ja/offline?x` })).toEqual({
    to: undefined,
    kept: 'root',
  });
});
