/** okeru の設定の動画（settings.ts）の舞台。更新の設定ごとのアプリを配り、開き、新しい版を公開する */
import { join } from 'node:path';

import { serve } from '../site';
import type { Locale } from './apps';
import type { buildSettingsApps } from './settingsApps';
import { openStage, type Text } from './stage';

const BASE = '/memo/';
/** 動画に出る字が書いてあるファイル */
const TEXTS = [
  'settings.ts',
  'settingsUpdates.ts',
  'apps.ts',
  '../../../../examples/memo/src/App.svelte',
];

export type SettingsApps = Awaited<ReturnType<typeof buildSettingsApps>>['apps'];
export type SettingsSet = Awaited<ReturnType<typeof openSettingsSet>>;

export async function openSettingsSet(locale: Locale, apps: SettingsApps) {
  const html = await Bun.file(join(import.meta.dir, 'stage.html')).text();
  const quiet = await serve(apps.quiet.folder, BASE);
  const button = await serve(apps.button.folder, BASE);
  const alone = await serve(apps.alone.folder, BASE);
  quiet.server = (path) => (path === '/film' ? html : undefined);
  const stage = await openStage(
    locale,
    new URL('film', quiet.url).href,
    TEXTS.map((name) => join(import.meta.dir, name)),
  );
  const { page, film, wait } = stage;
  const inside = page.frameLocator('#glass iframe');
  /** 新しい版だけにある所 */
  const newer = inside.locator('h1 small');

  const big = (text: Text): string => `<div class="big">${text[locale]}</div>`;
  const note = (text: Text): string => `<div class="note">${text[locale]}</div>`;
  const chip = (text: Text): string => `<div class="chip">${text[locale]}</div>`;
  const side = (...parts: string[]) => film('html', 'side', parts.join(''));
  const wide = (...parts: string[]) => film('html', 'wide', parts.join(''));
  const row = (code: string, what: Text): string =>
    `<div><code>${code}</code><span>${what[locale]}</span></div>`;
  const open = async (site: typeof quiet, grow = false): Promise<void> => {
    await film('open', `${site.url}${BASE.slice(1)}`, grow);
    await inside.getByRole('textbox').waitFor();
  };
  /** 開いたページのサービスワーカーが、ファイルを残し終えるのを待つ */
  const settled = async (): Promise<void> => {
    await inside.locator('body').evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await wait(1200);
  };
  /** 新しい版を公開して、アプリに見つけさせる。ふだんは自分で探しに行くが、動画では待たずに探させる */
  const publish = async (site: typeof quiet, folder: string): Promise<void> => {
    site.folder = folder;
    await inside.locator('body').evaluate(async () => {
      const found = await navigator.serviceWorker.ready;
      const changed = new Promise((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
      });
      await found.update();
      await changed;
    });
  };
  const stillOld = async (): Promise<void> => {
    if ((await newer.count()) > 0) throw new Error('まだ切り替わらないはずの所で、切り替わった');
  };

  return {
    ...stage,
    sites: { quiet, button, alone },
    inside,
    newer,
    big,
    note,
    chip,
    side,
    wide,
    row,
    open,
    settled,
    publish,
    stillOld,
    async close() {
      await stage.close();
      [quiet, button, alone].forEach((site) => {
        site.close();
      });
    },
  };
}
