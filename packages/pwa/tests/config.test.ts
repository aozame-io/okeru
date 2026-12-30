/** okeru.config.ts を読む所。コマンドは固めずにそのまま動かす */
import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { utimes } from 'node:fs/promises';
import { join } from 'node:path';

import type { Config } from '../../config/src/config';
import { wasmConfigIn } from '../../core/src/configFile';
import { manifest } from '../e2e/site';
import { pwaConfigIn } from '../src/build/configFile';
import { diagnose } from '../src/doctor/doctor';
import { finish, type FinishOptions } from '../src/finish';
import { okeru as sveltekit } from '../src/sveltekit';
import { okeru } from '../src/vite';
import { built as plain, clear, type Files, projectOf, says, write } from './apps';

afterEach(clear);

const built: Files = { ...plain, 'dist/manifest.webmanifest': JSON.stringify(manifest) };
/** 同じビルドを、別の名前のフォルダーに */
const builtIn = (folder: string): Files =>
  Object.fromEntries(
    Object.entries(built).map(([name, body]) => [name.replace('dist', folder), body]),
  );
const CLI = join(import.meta.dir, '../src/cli.ts');
const saying = (config: Config): Files => ({
  'okeru.config.ts': `const config: object = ${JSON.stringify(config)};\nexport default config;`,
});
const valueIn = async (root: string): Promise<FinishOptions | undefined> => {
  const read = await pwaConfigIn(root);
  return read?.value;
};
const workerIn = async (root: string): Promise<string | undefined> => {
  const value = await valueIn(root);
  return value?.worker;
};
const failure = async (files: Files): Promise<string> => {
  const root = await projectOf(files);
  try {
    await pwaConfigIn(root);
    return 'nothing failed';
  } catch (error) {
    return error instanceof Error ? error.message : 'no error';
  }
};
/** ワーカーに書かれたビルド */
const buildOf = async (path: string): Promise<Record<string, unknown>> => {
  const text = await Bun.file(path).text();
  return JSON.parse(/^const BUILD = (.+);$/mu.exec(text)?.[1] ?? '{}') as Record<string, unknown>;
};
async function command(
  cwd: string,
  ...args: string[]
): Promise<{ code: number; out: string; error: string }> {
  const child = Bun.spawn([process.execPath, CLI, ...args], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, error, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { code, out, error };
}

describe('読む', () => {
  test('無ければ何も言わない。webview の段だけでも同じ', async () => {
    expect(await pwaConfigIn(await projectOf({}))).toBeUndefined();
    const other = await projectOf(saying({ webview: { id: 'not an id' } }));
    expect(await pwaConfigIn(other)).toBeUndefined();
  });

  test('画面のための Rust は、どのパッケージの段でもない所に書く', async () => {
    expect(await wasmConfigIn(await projectOf({}))).toBeUndefined();
    const root = await projectOf(saying({ wasm: ['search', '../shared'], pwa: {} }));
    const read = await wasmConfigIn(root);
    expect(read?.value).toEqual([join(root, 'search'), join(root, '../shared')]);
    const warned = spyOn(console, 'warn').mockImplementation(() => undefined);
    await pwaConfigIn(root);
    expect(warned).not.toHaveBeenCalled();
    warned.mockRestore();
    const wrong = await projectOf({ 'okeru.config.toml': 'wasm = "search"' });
    await expect(wasmConfigIn(wrong)).rejects.toThrow(
      'okeru.config.toml, in `wasm`: it has to be a list',
    );
  });

  test('ファイルの中のパスは、そのファイルのフォルダーから数える', async () => {
    const root = await projectOf(
      saying({ pwa: { root: 'app', icon: 'a.png', addToWorker: 'w.js', also: { x: 'y' } } }),
    );
    expect(await valueIn(root)).toEqual({
      root: join(root, 'app'),
      icon: join(root, 'app/a.png'),
      addToWorker: join(root, 'w.js'),
      also: { x: join(root, 'y') },
    });
  });

  test('書き換えると、同じプロセスでも新しい中身になる', async () => {
    const root = await projectOf(saying({ pwa: { worker: 'one.js' } }));
    expect(await workerIn(root)).toBe('one.js');
    await write(root, saying({ pwa: { worker: 'two.js' } }));
    await utimes(join(root, 'okeru.config.ts'), 1, 1);
    expect(await workerIn(root)).toBe('two.js');
  });

  test('JavaScript でも書ける', async () => {
    const root = await projectOf({
      'okeru.config.mjs': 'export default { pwa: { leaveOut: (path) => path === "a" } };',
    });
    const read = await pwaConfigIn(root);
    expect(read?.value.leaveOut?.('a')).toBe(true);
  });

  test('書き間違いは、どのファイルのどこかを言って止まる', async () => {
    const config = 'okeru.config.ts';
    expect(await failure({ [config]: 'export default { pwa: { worker: 1 } };' })).toBe(
      'okeru: okeru.config.ts, in `pwa`: `worker`: it has to be text, and is a number',
    );
    expect(await failure({ [config]: 'export default { pwa: [] };' })).toContain('is a list');
    expect(await failure({ [config]: 'export default () => ({});' })).toContain('is a function');
    expect(await failure({ [config]: 'export const pwa = {};' })).toContain('no default export');
    expect(await failure({ [config]: 'export default {' })).toContain(
      'okeru.config.ts cannot be read',
    );
    expect(
      await failure({ [config]: 'export default {};', 'okeru.config.js': 'export default {};' }),
    ).toContain('both okeru.config.ts and okeru.config.js');
  });

  test('段の外に書いた設定は、効かないと教える', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => undefined);
    const root = await projectOf({ 'okeru.config.ts': 'export default { keep: {} };' });
    expect(await pwaConfigIn(root)).toBeUndefined();
    expect(warn.mock.calls.flat().join('\n')).toContain('`keep` does nothing here');
    warn.mockRestore();
  });
});

describe('コマンド', () => {
  test('ファイルの設定を使い、コマンドに書いた方が勝つ', async () => {
    const root = await projectOf({
      ...built,
      ...saying({ pwa: { worker: 'w.js', ignore: ['/a'], resend: ['/b'], visited: ['/c'] } }),
    });
    expect(await command(root, '--ignore', '/z')).toMatchObject({ code: 0 });
    expect(await buildOf(join(root, 'dist/w.js'))).toMatchObject({
      ignore: ['/z'],
      resend: ['/b'],
      visited: [{ path: '/c' }],
    });
    await write(root, { 'public/a.txt': '' });
    expect(await command(root, 'clean')).toMatchObject({ code: 0 });
    expect(await Bun.file(join(root, 'public/w.js')).text()).toContain('unregister');
    // MSW のあるプロジェクトでは、そのワーカーを道連れにしない
    expect(await Bun.file(join(root, 'public/w.js')).text()).not.toContain('okeruMocked = true');
    await write(root, { 'public/mockServiceWorker.js': '' });
    expect(await command(root, 'clean')).toMatchObject({ code: 0 });
    expect(await Bun.file(join(root, 'public/w.js')).text()).toContain('okeruMocked = true');
    // ワーカーの名前もファイルから分かる
    expect(await command(root, 'doctor')).toMatchObject({ code: 1, error: '' });
    const { out } = await command(root, 'doctor');
    expect(out).not.toContain('there is no');
  });

  test('モノレポの上のフォルダーから動かすと、読まなかったファイルを教える', async () => {
    const root = await projectOf(
      Object.fromEntries(
        Object.entries({ ...built, ...saying({ pwa: { worker: 'w.js' } }) }).map(([name, body]) => [
          `packages/app/${name}`,
          body,
        ]),
      ),
    );
    const { code, error } = await command(root, 'packages/app/dist');
    expect(code).toBe(0);
    expect(error).toContain(`${join('packages/app/okeru.config.ts')} is not read`);
    expect(await Bun.file(join(root, 'packages/app/dist/sw.js')).exists()).toBe(true);
    // 隣から動かしても分かる
    await write(root, { 'other/a.txt': '' });
    const beside = await command(join(root, 'other'), '../packages/app/dist');
    expect(beside.error).toContain('is not read');
  });
});

describe('プラグイン', () => {
  const resolved = (
    root: string,
    name = 'build',
  ): Parameters<ReturnType<typeof okeru>['configResolved']>[0] => ({
    root,
    base: '/',
    publicDir: join(root, 'public'),
    command: name,
    build: { outDir: 'dist', ssr: false },
    configFileDependencies: [],
  });

  test('Vite は、vite.config.ts の横のファイルを読み、プラグインに書いた方が勝つ', async () => {
    const root = await projectOf({
      ...builtIn('page/dist'),
      ...saying({ pwa: { worker: 'w.js', ignore: ['/a'] } }),
    });
    const plugin = okeru({ ignore: ['/z'], resend: undefined } as unknown as FinishOptions);
    const config = { ...resolved(join(root, 'page')), configFile: join(root, 'vite.config.ts') };
    await plugin.configResolved(config);
    await plugin.closeBundle.handler();
    expect(await buildOf(join(root, 'page/dist/w.js'))).toMatchObject({ ignore: ['/z'] });
    expect(config.configFileDependencies).toEqual([join(root, 'okeru.config.ts')]);
  });

  test('Vite の開発中は、まちがいを言うだけで止めない', async () => {
    const root = await projectOf({ 'okeru.config.ts': 'export default 1;' });
    const warn = spyOn(console, 'warn').mockImplementation(() => undefined);
    const plugin = okeru();
    await plugin.configResolved(resolved(root, 'serve'));
    // 開発サーバーを閉じても、前のビルドに触らない。フォルダーが無いので、触れば落ちる
    await plugin.closeBundle.handler();
    expect(warn.mock.calls.flat().join('\n')).toContain('okeru.config.ts');
    warn.mockRestore();
    await expect(okeru().configResolved(resolved(root))).rejects.toThrow('okeru.config.ts');
  });

  test('SvelteKit は、root のファイルを読む', async () => {
    const root = await projectOf({
      ...builtIn('client'),
      ...saying({ pwa: { worker: 'w.js' } }),
    });
    const adapter = { adapt: (builder: never): Promise<never> => Promise.resolve(builder) };
    await sveltekit(adapter, { root }).adapt({
      config: { paths: { base: '' } },
      getClientDirectory: () => join(root, 'client'),
      getBuildDirectory: () => root,
      prerendered: { pages: new Map() },
    } as never);
    expect(await Bun.file(join(root, 'client/w.js')).exists()).toBe(true);
  });

  test('コードから呼ぶ finish() は読まない', async () => {
    const root = await projectOf({ ...built, ...saying({ pwa: { worker: 'w.js' } }) });
    await finish(join(root, 'dist'), { root });
    expect(await Bun.file(join(root, 'dist/sw.js')).exists()).toBe(true);
  });
});

test('doctor は、読めないファイルをまちがいとして言い、ほかも見る', async () => {
  const root = await projectOf({ ...built, 'okeru.config.ts': 'export default 1;' });
  const { findings } = await diagnose('dist', { root });
  says(
    findings.map(({ kind, what }) => `${kind}: ${what}`),
    ['mistake: okeru.config.ts', 'mistake: there is no sw.js'],
  );
});
