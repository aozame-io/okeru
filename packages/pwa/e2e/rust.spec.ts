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

const says = (what: () => unknown): string => {
  try {
    return String(what());
  } catch (error) {
    return error instanceof Error ? error.message : 'no error';
  }
};
/** 配る形の WebAssembly も、合わない値を黙って別の数にしない */
async function looksAtValues(folder: string): Promise<void> {
  type Sizes = { count: unknown; add: (...values: unknown[]) => number };
  const made = (await import(join(folder, 'made.js'))) as {
    initSync: (from: { module: Uint8Array }) => void;
    countLines: (text: unknown) => number;
    Sizes: new (...values: unknown[]) => Sizes;
    tools: { sum: (...values: unknown[]) => number };
  };
  made.initSync({ module: await readFile(join(folder, 'made_bg.wasm')) });
  const sizes = new made.Sizes(255, 2, 2n ** 64n - 1n);
  expect([
    sizes.add(0.5, null, new Uint32Array([1, 2]), true),
    sizes.add(0, -3, [2 ** 32 - 1], false),
    made.countLines('a\nb'),
    made.tools.sum(1, 2, 3),
  ]).toEqual([259.5, 2 ** 32 + 251, 2, 6]);
  expect(
    [
      () => made.countLines(5),
      () => new made.Sizes(256, 1),
      () => new made.Sizes(1.5, 1),
      () => new made.Sizes(Number.NaN, 1),
      () => new made.Sizes(1, 'left'),
      () => new made.Sizes(1, 1, 2n ** 64n),
      () => {
        sizes.count = -1;
      },
      () => made.tools.sum(-1),
      () => made.tools.sum(1, 2, 300),
      () => sizes.add('1', null, [], true),
      () => sizes.add(1, 40_000, [], true),
      () => sizes.add(1, null, [1, -1], true),
      () => sizes.add(1, null, new Uint8Array(1), true),
      () => sizes.add(1, null, [], 'no'),
    ].map(says),
  ).toEqual([
    '`text` does not fit: invalid type: integer `5`, expected a string',
    '`count` does not fit: invalid value: integer `256`, expected u8',
    '`count` does not fit: invalid type: floating point `1.5`, expected u8',
    '`count` does not fit: invalid type: floating point `NaN`, expected u8',
    '`side` does not fit: invalid type: string "left", expected an integer',
    '`large` does not fit: invalid value: integer `18446744073709551616`, expected u64',
    '`count` does not fit: invalid value: integer `-1`, expected u8',
    '`first` does not fit: invalid value: integer `-1`, expected u8',
    '`others[1]` does not fit: invalid value: integer `300`, expected u8',
    '`part` does not fit: invalid type: string "1", expected f64',
    '`whole` does not fit: invalid value: integer `40000`, expected i16',
    '`all[1]` does not fit: invalid value: integer `-1`, expected u32',
    '`all` does not fit: invalid type: object, expected a Uint32Array',
    '`is_new` does not fit: invalid type: string "no", expected a boolean',
  ]);
}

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
  await looksAtValues(join(cwd, 'node_modules/@okeru/wasm/lines'));
  const { url, stop } = await start(app, cwd);
  const source = join(cwd, 'words/src/lib.rs');
  const first = await readFile(source, 'utf8');
  const title = page.locator('h1');
  const wrong = page.locator('vite-error-overlay .message-body');
  const kept = new Set<string | undefined>();
  page.on('response', (response) => {
    if (response.url().includes('/@okeru/wasm/')) kept.add(response.headers()['cache-control']);
  });
  try {
    await page.goto(url);
    await expect(title).toHaveText('2 words, 2 lines');
    await writeFile(source, first.replace('{} words', '{} good words'));
    await expect(title).toHaveText('2 good words, 2 lines');
    // Vite は node_modules の中を「変わらない」と言うので、そのままだと読み直しても前の物が出る
    expect([...kept]).toEqual(['no-cache']);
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
