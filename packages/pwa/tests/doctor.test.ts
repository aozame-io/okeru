import { afterEach, describe, expect, test } from 'bun:test';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { manifest, png } from '../e2e/site';
import { cleanupSource } from '../src/build/cleanup';
import { diagnose, textOf } from '../src/doctor/doctor';
import { finish } from '../src/finish';
import {
  built,
  clear,
  type Files,
  finished,
  found,
  page,
  projectOf,
  says,
  vite,
  write,
} from './apps';

afterEach(clear);

describe('手元のアプリ', () => {
  test('正しく仕上げたものには、何も言わない', async () => {
    const root = await finished();
    expect(await found(undefined, { root })).toEqual([]);
    expect(await found('dist', { root })).toEqual([]);
  });

  test('ビルドにつないでいなければ、フレームワークに合ったつなぎ方を言う', async () => {
    const fixes = await Promise.all(
      [{ vite: '1' }, { nuxt: '1' }, { '@sveltejs/kit': '1', vite: '1' }, { next: '1' }, {}].map(
        async (dependencies) => {
          const root = await projectOf({ 'package.json': JSON.stringify({ dependencies }) });
          const { findings } = await diagnose(undefined, { root });
          // scripts の外（mise など）から動かすビルドは見えないので、まちがいとは言い切らない
          expect(findings.map(({ kind }) => kind)).toEqual(['warning']);
          return findings[0]?.fix ?? '';
        },
      ),
    );
    [
      '@okeru/pwa/vite',
      '@okeru/pwa/nuxt',
      '@okeru/pwa/sveltekit',
      'Run `okeru`',
      'Run `okeru`',
    ].forEach((part, at) => {
      expect(fixes[at]).toContain(part);
    });
  });

  test('つないだのにワーカーが無ければ、ビルドし直すように言う', async () => {
    const root = await projectOf({ ...vite, ...built });
    says(await found(undefined, { root }), ['mistake: there is no sw.js in']);
  });

  test('ワーカーの無いフォルダがあり、つないでもいなければ、まちがいとしてつなぎ方を言う', async () => {
    const root = await projectOf({ ...vite, ...built, 'vite.config.ts': '' });
    const { findings } = await diagnose(undefined, { root });
    says(
      findings.map(({ kind, what, fix }) => `${kind}: ${what} ${fix}`),
      ['mistake: there is no sw.js in'],
    );
    expect(findings[0]?.fix).toContain('@okeru/pwa/vite');
  });

  test('フォルダは、絶対パスでも渡せる', async () => {
    const root = await finished();
    expect(await found(join(root, 'dist'), { root: '.' })).toEqual([]);
  });

  test('スクリプトから呼ぶ形も、つないだと見る', async () => {
    const wired = async (build: string, files: Files = {}): Promise<string[]> =>
      found(undefined, {
        root: await projectOf({ 'package.json': JSON.stringify({ scripts: { build } }), ...files }),
      });
    expect(await wired('next build && okeru')).toEqual([]);
    expect(await wired('astro build && bunx okeru dist --splash')).toEqual([]);
    expect(
      await wired('astro build && node finish.mjs', {
        'finish.mjs': "import { finish } from '@okeru/pwa/finish';",
      }),
    ).toEqual([]);
    expect(await wired('okeru clean && next build')).toHaveLength(1);
    expect(await wired('okeru-webview build')).toHaveLength(1);
  });

  test('仕上げたあとで変わったファイルと、消えたファイルを見つける', async () => {
    const root = await finished();
    await writeFile(join(root, 'dist/index.html'), 'other');
    await rm(join(root, 'dist/a b/logo@2x.png'));
    says(await found(undefined, { root }), [
      'cannot be found: a b/logo@2x.png.',
      '1 file changed after okeru had finished: index.html.',
    ]);
  });

  test('片づけ用のワーカーと、ほかのワーカーを見分ける', async () => {
    const root = await finished();
    await writeFile(join(root, 'dist/sw.js'), cleanupSource);
    says(await found(undefined, { root }), ['warning: sw.js is the one of `okeru clean`']);
    await writeFile(join(root, 'dist/sw.js'), 'const BUILD = 3;\nself.skipWaiting();');
    says(await found(undefined, { root }), ['mistake: sw.js was not written by okeru']);
  });

  test('自分のコードを足したワーカーも読める', async () => {
    const root = await projectOf({
      ...vite,
      ...built,
      'mine.js': 'const BUILD = {};\nvoid BUILD;',
    });
    await finish(join(root, 'dist'), { manifest, addToWorker: join(root, 'mine.js') });
    expect(await found(undefined, { root })).toEqual([]);
  });

  test('ワーカーの名前を変えたのに、画面に言っていないのを見つける', async () => {
    const root = await finished({ worker: 'worker.js' });
    says(await found(undefined, { root, worker: 'worker.js' }), [
      'mistake: the service worker is called worker.js, but the page starts sw.js',
    ]);
    const told = await finished(
      { worker: 'worker.js' },
      { 'dist/app.js': "okeru:build({worker:'/worker.js'})" },
    );
    expect(await found(undefined, { root: told, worker: 'worker.js' })).toEqual([]);
  });

  test('一緒に配るほかのフォルダと、SvelteKit のページのフォルダも見る', async () => {
    const root = await projectOf({
      'build/client/app.js': 'okeru:build',
      'build/client/icon-192.png': png(192),
      'build/client/icon-512.png': png(512),
      'build/prerendered/about.html': page,
      'more/late.js': '',
    });
    const also = { more: join(root, 'more') };
    await finish(join(root, 'build/client'), {
      manifest,
      also: { '': join(root, 'build/prerendered'), ...also },
    });
    expect(await found(undefined, { root, also })).toEqual([]);
    says(await found(undefined, { root }), ['cannot be found: more/late.js.']);
  });

  test('ほかの PWA ライブラリ、古い名前、片づけない dev を注意する', async () => {
    const root = await projectOf({
      'package.json': JSON.stringify({
        scripts: { dev: 'next dev', build: 'next build && okeru' },
        dependencies: { '@serwist/next': '9.6.0', '@okeru/okeru': '0.1.0-alpha.2' },
      }),
    });
    says(await found(undefined, { root }), [
      'warning: package.json also has @serwist/next.',
      'warning: @okeru/okeru is the old name',
      'warning: the script `dev` does not clean up',
    ]);
  });

  test('Next.js のサーバーでは、git に入るワーカーを注意する', async () => {
    const root = await projectOf({
      'package.json': JSON.stringify({ scripts: { build: 'next build && okeru' } }),
      '.next/required-server-files.json': JSON.stringify({ config: {} }),
      '.next/static/app.js': 'okeru:build',
      'public/icon-192.png': png(192),
      'public/icon-512.png': png(512),
    });
    await finish(join(root, 'public'), {
      manifest,
      also: { '_next/static': join(root, '.next/static') },
    });
    expect(await found(undefined, { root })).toEqual([]);
    await Bun.$`git init --quiet`.cwd(root);
    says(await found(undefined, { root }), [
      'warning: git does not ignore public/sw.js, which every build writes anew',
    ]);
    await writeFile(join(root, '.gitignore'), 'public/sw.js\n');
    expect(await found(undefined, { root })).toEqual([]);
  });

  test('見るものが無いときと、フォルダが決まらないときは、そう言う', async () => {
    const root = await projectOf({});
    await expect(diagnose(undefined, { root })).rejects.toThrow('neither a package.json nor');
    await expect(diagnose('dist', { root })).rejects.toThrow('there is no folder dist');
    await write(root, { 'dist/index.html': page, 'out/index.html': page });
    await expect(diagnose(undefined, { root })).rejects.toThrow('say which folder to look at');
  });
});

test('まちがいを先に、直し方と数を付けて書く', () => {
  const text = textOf({
    looked: 'dist',
    findings: [
      { kind: 'warning', what: 'one', fix: 'do this' },
      { kind: 'mistake', what: 'two', fix: 'do that' },
    ],
    next: 'later',
  });
  expect(text).toBe(
    '✗ two\n  → do that\n\n! one\n  → do this\n\nokeru: 1 mistake and 1 warning in dist',
  );
  expect(textOf({ looked: 'dist', findings: [], next: 'later' })).toBe(
    'okeru: nothing wrong was found in dist\nlater',
  );
});
