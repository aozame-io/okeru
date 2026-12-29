/** 動画を撮る舞台（stage.html）を開き、字幕・声・指を動かす道具をまとめる。どの台本でも使う */
import { join } from 'node:path';

import {
  createNarrator,
  loadVoice,
  startRecording,
  type Narrator,
  type Readings,
  type Recording,
} from '@aozame/dev-tools/film';
import { chromium, type Locator } from '@playwright/test';

import type { Locale } from './apps';
import { loadFonts } from './fonts';

/** そのままだと読み間違える言葉。`'` は声が下がる所 */
const READINGS: Readings = [
  ['okeru.config.ts', "オケルコンフィグティーエ'ス"],
  ['okeru', "オケ'ル"],
  ['package.json', "パッケージジェ'イソン"],
  ['defineConfig', "ディファインコンフィ'グ"],
  ['startPwa', "スタートピーダブリューエ'ー"],
  ['page', "ペ'ージ"],
  ['allow', "アラ'ウ"],
  ['id', "アイディ'ー"],
  ['maker', "メ'イカー"],
  ['choices', "チョ'イシズ"],
  ['every', "エ'ブリー"],
  ['reload', "リロ'ード"],
  ['ready', "レ'ディ"],
  ['update', "アップデ'ート"],
  ['true', "トゥ'ルー"],
  ['false', "フォ'ルス"],
  ['webview', "ウェブビュ'ー"],
  ['WebView', "ウェブビュ'ー"],
  ['Tauri', "タ'ウリ"],
  ['数行', "スーギョ'ー"],
  ['開い', 'ヒライ'],
  ['開く', 'ヒラク'],
  ['開き', 'ヒラキ'],
  // 「ナンデ（なぜ）」と読む
  ['何で作', "ナ'ニデツク"],
];

export type Text = Record<Locale, string>;

/** `address` は、stage.html を配っている場所。`files` は、動画に出る字が書いてあるファイル（台本やアプリのソース） */
export async function openStage(locale: Locale, address: string, files: string[]) {
  const voice = locale === 'ja' ? await loadVoice({ readings: READINGS }) : undefined;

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
  const fonts = await loadFonts(context, [join(import.meta.dir, 'stage.html'), ...files]);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(address);
  await fonts.check(page);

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
  const narrator = createNarrator({
    page,
    show: (words) => film('html', 'caption', words),
    ...(voice === undefined ? {} : { voice }),
    play: (sound) => recording?.play(sound),
    check: fonts.check,
    reading: (words) => Math.max(1800, words.length * 62),
  });
  const say = (text: Text, ...actions: Parameters<Narrator['say']>[1][]): Promise<void> =>
    narrator.say(text[locale], ...actions);

  return {
    page,
    context,
    film,
    wait,
    tap,
    type,
    say,
    /** いまの画面を、再生する前に見せる絵にする */
    async poster(file: string) {
      await page.screenshot({ path: file, type: 'jpeg', quality: 85 });
    },
    async start() {
      recording = await startRecording(page);
    },
    async save(file: string) {
      await recording?.save(file, { width: 1280, audio: '64k' });
    },
    close: () => browser.close(),
  };
}
