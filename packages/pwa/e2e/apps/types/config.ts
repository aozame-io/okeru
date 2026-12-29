import {
  every,
  keepAwake,
  onReceived,
  openedAsApp,
  outbox,
  startPwa,
  storageState,
  toggleFullscreen,
} from '@okeru/pwa';
import { defineConfig as okeruConfig } from '@okeru/pwa/config';
import { finish } from '@okeru/pwa/finish';
import { okeru as okeruForHono } from '@okeru/pwa/hono';
import nuxt from '@okeru/pwa/nuxt';
import { okeru as sveltekit } from '@okeru/pwa/sveltekit';
import { okeru } from '@okeru/pwa/vite';
/** 使う側の書き方が型に通ることと、間違いが型で分かること。宣言の中の読み込みが切れると、間違いも any で通ってしまう */
import node from '@sveltejs/adapter-node';
import type { Adapter } from '@sveltejs/kit';
import { Hono } from 'hono';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [okeru({ offline: 'index.html', manifest: { name: 'app', display: 'standalone' } })],
});
export const adapter: Adapter = sveltekit(node(), { offline: 'offline.html' });
export const served: Hono = new Hono().use(okeruForHono());
export const way: 'prompt' | 'ios' | 'mac' | 'browser' | undefined = startPwa({ every: 5 }).get()
  .way;
export const waiting: number = outbox().get()[0]?.since ?? 0;
export const stop: () => void = keepAwake({ onChange: (state) => state === 'refused' });
export const asApp: boolean = openedAsApp();
export const shown: 'on' | 'off' | 'refused' | 'unsupported' = await toggleFullscreen();
export const used: number | undefined = (await storageState()).usage;
export const worked: boolean = await every(60_000, (signal) => signal.aborted, {
  first: 5000,
  retry: (failed) => failed * 1000,
}).now();
onReceived(({ files }) => files.map((file): string => file.name));
export const { warnings } = await finish('dist', { needs: ['/*.wasm'] });

export const both = okeruConfig({
  pwa: { keep: { '/api/*': { how: 'network-first', days: 7 } } },
  webview: {
    page: 'dist',
    id: 'io.example.app',
    allow: { tray: '' },
    installer: { choices: true },
  },
});

// @ts-expect-error -- offline は文字
okeruConfig({ pwa: { offline: 1 } });
// @ts-expect-error -- 窓のアプリに頼めない言葉
okeruConfig({ webview: { allow: { nothing: '' } } });
// @ts-expect-error -- 段の外の設定
okeruConfig({ offline: 'index.html' });
// @ts-expect-error -- offline は文字
okeru({ offline: 1 });
// @ts-expect-error -- 残し方に無い言葉
okeru({ keep: { '/api/*': 'network' } });
// @ts-expect-error -- needs は並び
okeru({ needs: '/*.wasm' });
// @ts-expect-error -- 送り待ちに無い項目
outbox().get()[0]?.nothing;
// @ts-expect-error -- 受け取ったものに無い項目
onReceived(({ file }) => file);
// @ts-expect-error -- display に使えない値
okeru({ manifest: { display: 'window' } });
// @ts-expect-error -- offline は文字
sveltekit(node(), { offline: 1 });
// @ts-expect-error -- offline は文字
void finish('dist', { offline: 1 });
// @ts-expect-error -- offline は文字
nuxt({ offline: 1 }, undefined as never);
// @ts-expect-error -- 状態に無い言葉
keepAwake({ onChange: (state) => state === 'no' });
// @ts-expect-error -- 指定できるものは無い
okeruForHono({ offline: 1 });
