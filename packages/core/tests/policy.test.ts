import { expect, test } from 'bun:test';

import { letIn, loosened } from '../src/app/policy';

const ADDRESS = 'http://127.0.0.1:5';
const WANTED = { 'connect-src': ADDRESS, 'script-src': "'unsafe-eval'" };

test('a policy lets the test in, and nothing else', () => {
  const more = { 'connect-src': ADDRESS };
  expect(loosened("default-src 'self'; img-src *", more)).toBe(
    `default-src 'self'; img-src *; connect-src 'self' ${ADDRESS}`,
  );
  expect(loosened("connect-src 'none'", more)).toBe(`connect-src ${ADDRESS}`);
  // What has no rule is allowed already
  expect(loosened('img-src *', more)).toBe('img-src *');
});

test('it is found in a page as it is written there', () => {
  const page = (policy: string): string =>
    `<head><meta content="${policy}" http-equiv=Content-Security-Policy><meta name="x" content="y"></head>`;
  expect(letIn(page("script-src 'self'; connect-src https://a.example"), WANTED)).toBe(
    page(`script-src 'self' 'unsafe-eval'; connect-src https://a.example ${ADDRESS}`),
  );
  expect(letIn('<p>content</p>', WANTED)).toBe('<p>content</p>');
});
