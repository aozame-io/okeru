/** @okeru/webview の動画（webview.ts）の舞台。パソコンの枠の中に本物のデスクトップを流し、メモの窓を動かす */
import { join } from 'node:path';

import type { Locale } from './apps';
import { openDesk } from './desk';
import { card } from './draw';
import { openStage, type Text } from './stage';
import type { WindowApps } from './windowApps';

/** 動画に出る字が書いてあるファイル */
const TEXTS = [
  'webview.ts',
  'settingsWebview.ts',
  'settingsWebviewApps.ts',
  'versus.ts',
  'windowApps.ts',
  'apps.ts',
  '../../../../examples/memo/src/App.svelte',
];
/** メモの窓の枠の左上と、中身の大きさ */
const AT = { x: 150, y: 32 };
const WINDOW = { width: 660, height: 520 };
/** 押す所。窓の枠の左上から */
export const MENU = { x: 40, y: 53 };
export const SAVE = { x: 70, y: 88 };
export const FIELD = { x: 330, y: 202 };
export const KEEP = { x: 330, y: 337 };
export const CLOSE = { x: 640, y: 19 };

export async function openWindowSet(locale: Locale, apps: WindowApps) {
  const desk = await openDesk(locale);
  const html = await Bun.file(join(import.meta.dir, 'stage.html')).text();
  const site = Bun.serve({
    port: 0,
    idleTimeout: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === '/film')
        return new Response(html, { headers: { 'content-type': 'text/html' } });
      if (pathname === '/live') return desk.stream();
      const file = Bun.file(join(apps.page, pathname === '/' ? 'index.html' : pathname));
      return (await file.exists()) ? new Response(file) : new Response('', { status: 404 });
    },
  });
  const stage = await openStage(
    locale,
    new URL('film', site.url).href,
    TEXTS.map((name) => join(import.meta.dir, name)),
  );
  const { page, film, wait } = stage;
  const side = (...cards: string[]): Promise<unknown> => film('html', 'side', cards.join(''));
  const more = (id: string, ...cards: string[]): Promise<unknown> =>
    film('add', id, cards.join(''));
  const big = (text: Text): string => `<div class="big">${text[locale]}</div>`;
  const note = (text: Text): string => `<div class="note">${text[locale]}</div>`;

  const { app } = apps.names;
  const open = (): Promise<string> => {
    desk.start(apps.program);
    return desk.waitForWindow(app);
  };
  /** 窓の `at` の所を押す。押した所に輪を出す */
  const press = async (at: typeof AT): Promise<void> => {
    const to = { x: AT.x + at.x, y: AT.y + at.y };
    await desk.moveTo(to);
    const box = await page.locator('#live').boundingBox();
    if (box === null) throw new Error('デスクトップが画面に無い');
    await film('ring', box.x + to.x, box.y + to.y);
    await desk.click();
  };
  const leave = (): Promise<void> => desk.moveTo({ x: 890, y: 560 });

  // 前もって 1 度開き、窓の場所と大きさを決めて閉じる。次からは、アプリが自分でそこに開く
  const first = await open();
  await wait(1500);
  await desk.place(first, AT, WINDOW);
  await wait(1000);
  const place = await desk.placeOf(first);
  await desk.key('alt+F4');
  await desk.waitForClose(app);

  const terminal = (...lines: string[]): Promise<unknown> =>
    film('html', 'wide', card('Terminal', lines.join('\n'), 'dark'));

  return {
    ...stage,
    desk,
    side,
    more,
    big,
    note,
    terminal,
    press,
    leave,
    openApp: async (): Promise<void> => {
      await open();
    },
    /** もう一度開き、前と同じ所に開いたかを確かめる */
    async openAgain(): Promise<void> {
      const again = await desk.placeOf(await open());
      if (!Bun.deepEquals(again, place))
        throw new Error(`窓が元の所に開かない: ${JSON.stringify(again)}`);
    },
    async close(): Promise<void> {
      await stage.close();
      await desk.close();
      await site.stop(true);
    },
  };
}
