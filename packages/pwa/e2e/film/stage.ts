/** 動画を撮る舞台（stage.html）を開き、字幕・声・指を動かす道具をまとめる。どの台本でも使う */
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { chromium, type Locator } from '@playwright/test';

import type { Locale } from './apps';
import { loadFonts, watchFonts } from './fonts';
import { startRecording, type Recording } from './record';
import { secondsOf } from './sound';
import { loadVoice } from './voice';

/** 文と文の間（ミリ秒） */
const BREATH = 350;

export type Text = Record<Locale, string>;
type Action = () => Promise<unknown>;

/** `address` は、stage.html を配っている場所。`files` は、動画に出る字が書いてあるファイル（台本やアプリのソース） */
export async function openStage(locale: Locale, address: string, files: string[]) {
  const read = locale === 'ja' ? await loadVoice() : undefined;

  const executablePath = process.env['CHROMIUM'];
  const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath });
  const context = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    colorScheme: 'light',
    locale: locale === 'ja' ? 'ja-JP' : 'en-US',
    timezoneId: 'Asia/Tokyo',
  });
  // 動画で字が読めるように、端末の中のアプリを大きくする
  await context.addInitScript(() => {
    if (globalThis.self === globalThis.top) return;
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.setProperty('zoom', '1.3');
    });
  });
  await loadFonts(context, [join(import.meta.dir, 'stage.html'), ...files]);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(address);
  const checkFonts = await watchFonts(page);

  const film = (name: string, ...args: unknown[]): Promise<unknown> =>
    page.evaluate(
      ([method, given]) => {
        const all = Reflect.get(globalThis, 'film') as Record<string, (...a: unknown[]) => unknown>;
        return all[method]?.(...given);
      },
      [name, args] as const,
    );
  const wait = (ms: number): Promise<void> => page.waitForTimeout(ms);
  const tap = async (target: Locator): Promise<void> => {
    const box = await target.boundingBox();
    if (box === null) throw new Error('押す所が画面に無い');
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await film('move', x, y, 450);
    await film('tap');
    await page.mouse.click(x, y);
    await wait(220);
    // 指を残すと、下の文字が読めない
    await film('lift');
  };
  const type = (text: Text): Promise<void> => page.keyboard.type(text[locale], { delay: 95 });
  let recording: Recording | undefined;
  /** 字幕を出して読み上げる。台本の `|` を読むときに、`actions` を 1 つずつ始める。どちらも終わるまで待つ */
  const say = async (text: Text, ...actions: Action[]): Promise<void> => {
    const words = text[locale];
    const speech = read?.(words);
    await film('html', 'caption', words.replaceAll('|', ''));
    if (speech !== undefined) recording?.play(speech.sound);
    const length =
      speech === undefined
        ? Math.max(1800, words.length * 62)
        : secondsOf(speech.sound) * 1000 + BREATH;
    const parts = words.split('|');
    const cues =
      speech?.cues.map((at) => at * 1000) ??
      parts
        .slice(0, -1)
        .map((_, at) => (parts.slice(0, at + 1).join('').length / words.length) * length);
    if (cues.length !== actions.length) throw new Error(`印と動きの数が違う: ${words}`);
    const began = Date.now();
    const acted = actions.reduce(async (before, action, at) => {
      await before;
      const late = Date.now() - began - (cues[at] ?? 0);
      if (late > 400) console.warn(`動きが言葉より ${String(late)} ミリ秒遅い: ${words}`);
      await wait(Math.max(0, -late));
      await action();
    }, Promise.resolve());
    await Promise.all([wait(length), acted.then(checkFonts)]);
  };

  return {
    page,
    context,
    film,
    wait,
    tap,
    type,
    say,
    async start() {
      recording = await startRecording(page);
    },
    async save(file: string) {
      await mkdir(dirname(file), { recursive: true });
      await recording?.save(file);
    },
    close: () => browser.close(),
  };
}
