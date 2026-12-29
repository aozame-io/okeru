/** 設定の動画（settings.ts）に出すもの。メモのアプリを、更新の設定ごとに 2 つの版でビルドし、設定ファイルも本当に使ってみる */
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { buildMemos, EXAMPLES, NEWER, type Changes, type Locale } from './apps';

/** 更新を知らせない */
const QUIET: Changes = { 'src/App.svelte': [['{#if $pwa.ready}', '{#if false}']] };

/** 触ってから切り替わるまで。動画では 1 分も待てない（画面にも、短くしていると出す） */
const IDLE = 7000;
/** 触られていない間に切り替える */
const ALONE: Changes = {
  'src/App.svelte': [
    ['{#if $pwa.ready}', '{#if false}'],
    [
      'const pwa = startPwa();',
      `let touched = 0;
  addEventListener('pointerdown', () => {
    touched = Date.now();
  });
  const pwa = startPwa({ reload: () => Date.now() - touched > ${String(IDLE)} });`,
    ],
  ],
};

export const buildSettingsApps = (locale: Locale) =>
  buildMemos(locale, {
    quiet: [QUIET],
    quietNewer: [QUIET, NEWER],
    button: [],
    buttonNewer: [NEWER],
    alone: [ALONE],
    aloneNewer: [ALONE, NEWER],
  });

/**
 * 動画に出す okeru.config.ts で本当にビルドし、`wrong` ではまちがいの知らせが出ることを確かめて、その文を返す。
 * 動画のコードが古くなったら、ここで落ちる
 */
export async function tryConfig(right: string, wrong: string): Promise<string> {
  const work = await mkdtemp(join(EXAMPLES, '.film-config-'));
  try {
    await cp(join(EXAMPLES, 'memo'), work, {
      recursive: true,
      filter: (path) => !path.endsWith('/dist'),
    });
    await cp(join(work, 'public/icon.png'), join(work, 'assets/logo.png'));
    await Bun.write(
      join(work, 'public/offline.html'),
      '<!doctype html><html><head><title>offline</title></head><body></body></html>',
    );
    const build = async (config: string) => {
      await Bun.write(join(work, 'okeru.config.ts'), config);
      const { exitCode, stdout, stderr } = await Bun.$`bunx --bun vite build`
        .cwd(work)
        .nothrow()
        .quiet();
      return { exitCode, said: `${stdout.toString()}\n${stderr.toString()}` };
    };
    const good = await build(right);
    if (good.exitCode !== 0) throw new Error(`動画の設定でビルドできない\n${good.said}`);
    const bad = await build(wrong);
    const line = bad.said.split('\n').find((one) => one.includes('okeru.config.ts, in `pwa`'));
    if (bad.exitCode === 0 || line === undefined)
      throw new Error(`まちがった設定で止まらない\n${bad.said}`);
    return Bun.stripANSI(line).replace(/^.*?okeru: /u, 'okeru: ');
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
