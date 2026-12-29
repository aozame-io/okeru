/** 使う人が 1 つの関数だけを読み込んだとき、残りが付いてこないこと。サーバーでも読み込めて、何もしないこと */
import { expect, test } from 'bun:test';
import { join } from 'node:path';

import { every, keepAwake, openedAsApp, storageState, toggleFullscreen } from '../src/page';

const page = join(import.meta.dir, '../dist/page.js');

test.each(['keepAwake', 'openedAsApp', 'toggleFullscreen', 'storageState', 'every'])(
  '%s だけなら、サービスワーカーを始めるコードは入らない',
  async (name) => {
    const built = await Bun.build({
      entrypoints: ['/entry.js'],
      files: { '/entry.js': `import { ${name} } from ${JSON.stringify(page)}; ${name}();` },
      target: 'browser',
      minify: true,
    });
    const text = (await built.outputs[0]?.text()) ?? '';
    // finish() が、startPwa() を呼ぶアプリかどうかを見分ける目印
    expect(text).not.toContain('okeru:build');
    expect(text).not.toContain('okeru:received');
    expect(text.length).toBeGreaterThan(50);
    expect(text.length).toBeLessThan(2000);
  },
);

test('サーバーでは何もしない', async () => {
  expect(openedAsApp()).toBe(false);
  expect(await toggleFullscreen()).toBe('unsupported');
  let done = 0;
  const job = every(1, () => {
    done += 1;
  });
  expect(await job.now()).toBe(false);
  job.stop();
  expect(done).toBe(0);
  keepAwake()();
  expect(await storageState()).toEqual({
    usage: undefined,
    quota: undefined,
    persisted: undefined,
  });
});
