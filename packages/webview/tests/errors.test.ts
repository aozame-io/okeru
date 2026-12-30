/** What a page writes down of an error. */
import { afterAll, beforeAll, expect, test } from 'bun:test';

import { beginAsking, endAsking } from './asking';

beforeAll(beginAsking);
afterAll(endAsking);

test('a place has neither the site nor what the address asks for', async () => {
  const { framesOf } = await import('../src/page/errors');
  const safari = 'save@app://localhost/assets/a-1.js:3:14\n@app://localhost/b.js?token=1:2:3\n';
  expect(framesOf(safari, '', false)).toEqual(['save@/assets/a-1.js:3:14', '@/b.js:2:3']);
  const edge = `SyntaxError: "my
at home" is not valid
    at JSON.parse (<anonymous>)
    at async save (http://app.localhost/assets/a.js:3:14)
    at http://app.localhost/#/notes/7:1:2
    at data:text/javascript,secret:1:2`;
  const message = '"my\nat home" is not valid';
  expect(framesOf(edge, message, true)).toEqual([
    'at JSON.parse (<anonymous>)',
    'at async save (/assets/a.js:3:14)',
    'at /:1:2',
    'at data:…',
  ]);
  // The words of an error can be changed after it was made
  expect(framesOf(edge, 'other', true)).toHaveLength(4);
});

test('an error says what it is, and not what it quotes', async () => {
  const { textOf } = await import('../src/page/errors');
  const inner = new TypeError('a.b is undefined');
  const error = new Error('no "one" and\n"two" here', { cause: inner });
  inner.stack = '';
  error.stack = 'f@app://localhost/a.js:1:2';
  expect(textOf(error, false)).toBe(
    'Error: no "…" here\n  f@/a.js:1:2\nbecause of\nTypeError: a.b is undefined',
  );
  expect(textOf('only "text"', false)).toBe('only "…"');
  expect(textOf('no https://me:word@example.com/a/b?key=1 there', false)).toBe('no /a/b there');
  expect([{ password: 1 }, [1], 7, Symbol('a')].map((one) => textOf(one, false))).toEqual([
    'not an Error but Object',
    'not an Error but Array',
    'not an Error but number',
    'not an Error but symbol',
  ]);
  const round = new Error('round');
  round.cause = round;
  round.stack = '';
  expect(textOf(round, false).match(/round/gu)).toHaveLength(4);
});

test('許可が無いと断られたら、足す言葉を言う', async () => {
  const { ask } = await import('../src/page/ask');
  const answers = globalThis.fetch;
  globalThis.fetch = Object.assign(
    () => Promise.resolve(new Response('', { status: 403 })),
    answers,
  );
  const said = async (name: string): Promise<string> => {
    try {
      await ask(name);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') return error.message;
    }
    return 'nothing';
  };
  expect(await said('top')).toContain('--allow top');
  expect(await said('progress')).toContain('`badge` to `allow`');
  expect(await said('diskwrite/%7B%7D')).toContain('--allow files');
  // 許可はあるので、断った訳はほかにある
  expect(await said('power')).toBe('');
  globalThis.fetch = answers;
});
