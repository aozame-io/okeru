import { expect, test } from 'bun:test';

import { notesOf } from '../scripts/releaseNotes';

const page = `# What's new

Text.

## 0.1.0

1 January 2027

See [this](sending.md#a), [that](../webview/index.md), [here](#x) and [npm](https://www.npmjs.com/).

## 0.1.0-alpha.9

Older.
`;

test('その版の節だけを取り出し、リンクをガイドのサイトに向ける', () => {
  expect(notesOf(page, '0.1.0', 'pwa')).toBe(
    `1 January 2027

See [this](https://aozame-io.github.io/okeru/pwa/sending#a), [that](https://aozame-io.github.io/okeru/webview/index), [here](https://aozame-io.github.io/okeru/pwa/whats-new#x) and [npm](https://www.npmjs.com/).`,
  );
  expect(notesOf(page, '0.1.0-alpha.9', 'pwa')).toBe('Older.');
});

test('書いていない版は undefined', () => {
  expect(notesOf(page, '0.1.1', 'pwa')).toBeUndefined();
});
