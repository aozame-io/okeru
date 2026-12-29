/** ガイドのサイトのトップページの絵（docs/images/samples-*.png）を、本物のサンプルアプリから撮る: `mise run site:pictures` */
import { join } from 'node:path';

import { chromium } from '@playwright/test';

import { loadFonts, watchFonts } from './film/fonts';
import { serve } from './site';

const ROOT = join(import.meta.dir, '../../..');
const BASE = '/okeru/demo/';
const NOW = new Date('2026-12-16T09:41:00+09:00');
const PHONE = { width: 390, height: 780 };

/** アプリと、入れておく中身（localStorage） */
const APPS: Record<string, Record<string, unknown>> = {
  budget: {
    'okeru-budget:install-later': 'yes',
    'okeru-budget:data': {
      budget: 50_000,
      entries: [
        { id: '1', day: '2026-12-15', kind: '食べもの', yen: 2480 },
        { id: '2', day: '2026-12-14', kind: '日用品', yen: 1320 },
        { id: '3', day: '2026-12-12', kind: '遊び', yen: 6800 },
        { id: '4', day: '2026-12-10', kind: '交通', yen: 960 },
        { id: '5', day: '2026-12-06', kind: '食べもの', yen: 5240 },
      ],
    },
  },
  todo: {
    'okeru-todo:install-later': 'yes',
    'okeru-todo:tasks': [
      { id: '1', title: '年賀状を出す', done: false },
      { id: '2', title: '電球を買う', done: false },
      { id: '3', title: '図書館に本を返す', done: true },
      { id: '4', title: '新幹線を予約する', done: false },
      { id: '5', title: '自転車の空気を入れる', done: true },
    ],
  },
  calendar: {
    'okeru-calendar:install-later': 'yes',
    'okeru-calendar:plans': [
      { id: '1', day: '2026-12-16', time: '10:00', title: '歯医者' },
      { id: '2', day: '2026-12-16', time: '19:00', title: '忘年会' },
      { id: '3', day: '2026-12-24', time: '18:30', title: 'ケーキを受け取る' },
    ],
  },
};

const executablePath = process.env['CHROMIUM'];
const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath });
const site = await serve(join(ROOT, 'examples/.site'), BASE);

/** 絵に出る字が書いてあるファイル。UI の部品が持つ言葉もあるので、アプリはビルドしたものを見る */
const texts = [
  import.meta.path,
  ...(await Array.fromAsync(
    new Bun.Glob(`{${Object.keys(APPS).join(',')}}/**/*.{js,html}`).scan({
      cwd: join(ROOT, 'examples/.site'),
      absolute: true,
    }),
  )),
];

async function shoot(app: string, colorScheme: 'light' | 'dark'): Promise<string> {
  const context = await browser.newContext({
    viewport: PHONE,
    deviceScaleFactor: 2,
    colorScheme,
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    serviceWorkers: 'block',
  });
  await context.clock.setFixedTime(NOW);
  await context.addInitScript((stored) => {
    Object.entries(stored).forEach(([key, value]) => {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    });
  }, APPS[app] ?? {});
  await loadFonts(context, texts);
  const page = await context.newPage();
  await page.goto(new URL(`${BASE}${app}/`, site.url).href, { waitUntil: 'networkidle' });
  const checkFonts = await watchFonts(page);
  await checkFonts();
  const picture = await page.screenshot();
  await context.close();
  return picture.toString('base64');
}

await Promise.all(
  (['light', 'dark'] as const).map(async (theme) => {
    const shots = await Promise.all(Object.keys(APPS).map((app) => shoot(app, theme)));
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
    });
    const [ground, edge] = theme === 'light' ? ['#fbeee8', '#1d2330'] : ['#2e1a11', '#4c525b'];
    await page.setContent(`<style>
      body { display: flex; gap: 56px; justify-content: center; align-items: start; height: 800px; margin: 0; overflow: hidden; background: ${ground}; }
      img { width: 330px; margin-top: 96px; border: 9px solid ${edge}; border-radius: 44px; box-shadow: 0 16px 40px #0003; }
      img:nth-child(2) { margin-top: 48px; }
    </style>${shots.map((shot) => `<img src="data:image/png;base64,${shot}">`).join('')}`);
    await page.screenshot({ path: join(ROOT, `docs/images/samples-${theme}.png`) });
  }),
);
await browser.close();
site.close();
