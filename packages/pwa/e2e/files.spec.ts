/** 重いファイルと、動画や音声 */
import { writeFile } from 'node:fs/promises';

import { expect, test, type Page } from '@playwright/test';

import { finish } from '../src/finish';
import { controlled, lookAndChange } from './page';
import { build, manifest, png, serve, type Site } from './site';

/** 1 秒の無音（16 ビット、1 チャンネル、44.1 kHz） */
function wav(): Uint8Array {
  const rate = 44_100;
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + rate * 2, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(rate * 2, 40);
  return Buffer.concat([head, Buffer.alloc(rate * 2)]);
}

const heavyApp = async (version: string): Promise<string> => {
  const folder = await build(version);
  await writeFile(`${folder}/heavy.bin`, Buffer.alloc(6_000_000, 'heavy'));
  await writeFile(`${folder}/sound.wav`, wav());
  await finish(folder, { manifest });
  return folder;
};

let site: Site;
test.beforeEach(async () => {
  site = await serve(await heavyApp('v1'));
});
test.afterEach(() => {
  site.close();
});

test('重いファイルは使うまで落とさず、使ったあとは、版が変わってもつながらずに読める', async ({
  page,
}) => {
  await page.goto(site.url);
  await controlled(page);
  expect(site.asked).not.toContain('/heavy.bin');
  const size = (): Promise<number> =>
    page.evaluate(async () => {
      const answer = await fetch('/heavy.bin');
      const body = await answer.blob();
      return body.size;
    });
  expect(await size()).toBe(6_000_000);
  await expect
    .poll(() => page.evaluate(async () => (await caches.match('/heavy.bin')) !== undefined))
    .toBe(true);
  site.asked = [];
  site.folder = await heavyApp('v2');
  await lookAndChange(page);
  await page.reload();
  site.folder = undefined;
  expect(await size()).toBe(6_000_000);
  expect(site.asked).not.toContain('/heavy.bin');
});

/** 音声を読み込んで真ん中へ飛び、長さと今の場所を返す */
const seek = (page: Page): Promise<unknown> =>
  page.evaluate(async () => {
    const audio = new Audio('/sound.wav');
    await new Promise((resolve, reject) => {
      audio.addEventListener('loadedmetadata', resolve, { once: true });
      audio.addEventListener('error', () => {
        reject(new Error(audio.error?.message));
      });
      audio.load();
    });
    const moved = new Promise((resolve) => {
      audio.addEventListener('seeked', resolve, { once: true });
    });
    audio.currentTime = 0.5;
    await moved;
    return [audio.duration, audio.currentTime];
  });

test('@ や空白や日本語の入った名前のファイルも、つながらないときに出る', async ({ page }) => {
  const names = ['logo@2x.png', 'a b+c,d.png', '絵.png', '100%.png'];
  const folder = await build('v3');
  await Promise.all(names.map((name) => writeFile(`${folder}/${name}`, png(16))));
  await finish(folder, { manifest });
  site.folder = folder;
  await page.goto(site.url);
  await controlled(page);
  site.folder = undefined;
  const shows = (address: string): Promise<boolean> =>
    page.evaluate(
      (src) =>
        new Promise<boolean>((resolve) => {
          const image = new Image();
          image.addEventListener('load', () => {
            resolve(true);
          });
          image.addEventListener('error', () => {
            resolve(false);
          });
          image.src = src;
        }),
      address,
    );
  // HTML に書いたままの形と、encodeURIComponent した形
  const addresses = [
    '/logo@2x.png',
    '/a b+c,d.png',
    '/絵.png',
    ...names.map((name) => `/${encodeURIComponent(name)}`),
  ];
  const shown = await Promise.all(addresses.map(shows));
  expect(addresses.filter((_, at) => shown[at] !== true)).toEqual([]);
});

test('つながらなくても音声が鳴らせて、途中へ飛べる', async ({ page }) => {
  await page.goto(site.url);
  await controlled(page);
  site.folder = undefined;
  expect(await seek(page)).toEqual([1, 0.5]);
});

test('ファイルの一部だけを求められたら、その部分を返す', async ({ page }) => {
  await page.goto(site.url);
  await controlled(page);
  site.folder = undefined;
  const get = (range: string): Promise<unknown> =>
    page.evaluate(async (asked) => {
      const answer = await fetch('/same.txt', { headers: { range: asked } });
      return [answer.status, answer.headers.get('content-range'), await answer.text()];
    }, range);
  const parts = [await get('bytes=0-2'), await get('bytes=-7'), await get('bytes=99-')];
  expect(parts).toEqual([
    [206, 'bytes 0-2/25', 'the'],
    [206, 'bytes 18-24/25', 'version'],
    [416, 'bytes */25', ''],
  ]);
});

test('インストールされたら、データを消さないようブラウザに頼む', async ({ page, browserName }) => {
  await page.goto(site.url);
  const asked = await page.evaluate(() => {
    let count = 0;
    navigator.storage.persist = () => {
      count += 1;
      return Promise.resolve(true);
    };
    dispatchEvent(new Event('appinstalled'));
    return count;
  });
  // Firefox は本人に確認を出すので頼まない
  expect(asked).toBe(browserName === 'firefox' ? 0 : 1);
});
