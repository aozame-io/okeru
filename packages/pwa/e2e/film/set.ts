/** okeru の紹介の動画（film.ts）の舞台。端末の中の本物のアプリと、それを配るサーバーを動かす */
import { join } from 'node:path';

import type { FrameLocator } from '@playwright/test';

import { serve } from '../site';
import type { Apps, Locale } from './apps';
import { openStage } from './stage';

export type { Text } from './stage';
export const BASE = '/memo/';
/** 動画に出る字が書いてあるファイル */
const TEXTS = ['film.ts', 'apps.ts', '../../../../examples/memo/src/App.svelte'];

export async function openSet(locale: Locale, apps: Apps) {
  const site = await serve(apps.first, BASE);
  const bare = await serve(apps.bare, BASE);
  const html = await Bun.file(join(import.meta.dir, 'stage.html')).text();
  site.server = (path) => (path === '/film' ? html : undefined);
  const stage = await openStage(
    locale,
    new URL('film', site.url).href,
    TEXTS.map((name) => join(import.meta.dir, name)),
  );
  const { page, context, film } = stage;
  const inside: FrameLocator = page.frameLocator('#glass iframe');
  /** 電波を切る、つなぐ */
  const connect = async (on: boolean): Promise<void> => {
    await film('set', 'phone', 'cut', !on);
    site.folder = on ? apps.first : undefined;
    bare.folder = on ? apps.bare : undefined;
    await context.setOffline(!on);
  };

  return {
    ...stage,
    inside,
    connect,
    bareUrl: `${bare.url}${BASE.slice(1)}`,
    /** 新しい版を公開して、アプリに見つけさせる */
    publish: async (): Promise<void> => {
      site.folder = apps.newer;
      // ふだんは、開いたとき・戻ったとき・1 時間ごとに探す。動画では待たずに探させる
      await page.evaluate(async () => {
        const found = await navigator.serviceWorker.getRegistration('/memo/');
        await found?.update();
      });
      await inside.locator('.news').waitFor();
    },
    async close() {
      await stage.close();
      site.close();
      bare.close();
    },
  };
}
