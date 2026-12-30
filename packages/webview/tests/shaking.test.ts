/** The page of an app has all of `@okeru/pwa` in `@okeru/webview/page`, and only what it uses goes into it. */
import { expect, test } from 'bun:test';
import { join } from 'node:path';

// oxlint-disable-next-line import/no-namespace -- 名前の全部を比べる
import * as pwa from '../../pwa/src/page';
// oxlint-disable-next-line import/no-namespace -- 上と同じ
import * as webview from '../src/inPage';

test('all that a page can do with @okeru/pwa is there', () => {
  const names = Object.keys(webview);
  expect(Object.keys(pwa).filter((name) => !names.includes(name))).toEqual([]);
});

test('an app that takes one function of the window gets no code for the service worker', async () => {
  const page = join(import.meta.dir, '../src/inPage.ts');
  const built = await Bun.build({
    entrypoints: ['/entry.js'],
    files: { '/entry.js': `import { setMenu } from ${JSON.stringify(page)}; setMenu([]);` },
    target: 'browser',
    minify: true,
  });
  const text = (await built.outputs[0]?.text()) ?? '';
  // By these `okeru` knows whether an app starts it by itself
  expect(text).not.toContain('okeru:build');
  expect(text).not.toContain('okeru:received');
  expect(text.length).toBeLessThan(2000);
});
