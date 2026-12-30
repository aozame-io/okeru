/** 画面のために Rust で書いたものを、アプリと一緒に開発する */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { buildApp, output, RUST, start, type App } from './apps';

const VITE = [process.execPath, '--bun', 'x', '--no-install', 'vite'];
const CLI = [process.execPath, 'node_modules/@okeru/pwa/dist/cli.js', 'wasm'];
/** 開発サーバーを、配るものとして動かす */
const app: App = {
  ...RUST,
  name: 'rust while it is made',
  build: [],
  server: [process.execPath, '--bun', 'node_modules/vite/bin/vite.js'],
};
const failed = async (command: readonly string[], cwd: string): Promise<string> => {
  try {
    await output(command, cwd, app.env);
    return 'nothing failed';
  } catch (error) {
    return error instanceof Error ? error.message : 'no error';
  }
};

test('保存すると作り直して画面に出る。まちがいは画面に出て、型がずれたらビルドできない', async ({
  page,
}) => {
  test.setTimeout(400_000);
  const cwd = await buildApp(app);
  await writeFile(
    join(cwd, 'vite.config.ts'),
    `import { okeru } from '@okeru/pwa/vite';
export default { plugins: [okeru()], server: { host: '127.0.0.1', port: Number(process.env.PORT) } };`,
  );
  expect(await output(CLI, cwd, app.env)).toContain('@okeru/wasm/words, @okeru/wasm/lines');
  const { url, stop } = await start(app, cwd);
  const source = join(cwd, 'words/src/lib.rs');
  const first = await readFile(source, 'utf8');
  const title = page.locator('h1');
  const wrong = page.locator('vite-error-overlay .message-body');
  try {
    await page.goto(url);
    await expect(title).toHaveText('2 words, 2 lines');
    await writeFile(source, first.replace('{} words', '{} good words'));
    await expect(title).toHaveText('2 good words, 2 lines');
    await writeFile(source, first.replace('self.0.len()', 'self.1'));
    await expect(wrong).toContainText('no field `1` on type');
    // 後から開いた画面にも出る
    await page.reload();
    await expect(wrong).toContainText('no field `1` on type');
    await writeFile(source, first);
    await expect(title).toHaveText('2 words, 2 lines');
    await expect(wrong).toHaveCount(0);
  } finally {
    await stop();
  }
  await writeFile(source, first.replace('text: &str', 'text: &str, _most: u32'));
  const said = await failed([...VITE, 'build'], cwd);
  expect(said).toContain('the page does not fit to the functions of @okeru/wasm');
  expect(said).toContain('main.ts(');
});

// 描く側（サーバー）では始めず、ブラウザで始まる
test('Vite でないビルドは、先に okeru wasm を動かす', async ({ page }) => {
  test.setTimeout(400_000);
  const other: App = {
    name: 'rust with next',
    from: 'next',
    assets: 'public',
    wasm: ['words'],
    files: {
      ...Object.fromEntries(
        await Promise.all(
          ['Cargo.toml', 'Cargo.lock', 'src/lib.rs'].map(
            async (name): Promise<[string, string]> => [
              `words/${name}`,
              await readFile(join(import.meta.dirname, 'apps/rust/words', name), 'utf8'),
            ],
          ),
        ),
      ),
      'app/words.jsx': `'use client';
import { useEffect, useState } from 'react';
import { Words } from '@okeru/wasm/words';
export function Count() {
  const [said, say] = useState('');
  useEffect(() => say(new Words('one two three').say()), []);
  return <h2>{said}</h2>;
}`,
      'app/page.jsx': `import { Count } from './words';
export default () => <Count />;`,
    },
    build: [CLI, [process.execPath, '--bun', 'x', '--no-install', 'next', 'build']],
    env: { ...RUST.env, EXPORT: '1' },
    folder: 'out',
  };
  const { url, stop } = await start(other, await buildApp(other));
  try {
    await page.goto(url);
    await expect(page.locator('h2')).toHaveText('3 words');
  } finally {
    await stop();
  }
});
