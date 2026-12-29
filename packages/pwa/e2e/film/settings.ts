/**
 * okeru の設定のしかたの動画（docs/images/demo/settings.mp4 と、docs/images/ja/demo/settings.mp4）を撮る:
 * `mise run site:film:settings`。舞台と声は紹介の動画（film.ts）と同じ。更新の場面は、更新の設定ごとにビルドした
 * 本物のアプリで、新しい版を本当に公開して撮る。`ja` か `en` を渡すと、その言語だけを撮る。
 */
import { join } from 'node:path';

import type { Locale } from './apps';
import { card, inline } from './draw';
import { buildSettingsApps, tryConfig } from './settingsApps';
import { openSettingsSet, type SettingsApps } from './settingsSet';
import { showUpdates } from './settingsUpdates';
import type { Text } from './stage';

const ROOT = join(import.meta.dir, '../../../..');
const IMAGES = join(ROOT, 'docs/images');

const ICON = "icon: 'assets/logo.png',";
const OFFLINE = "offline: 'offline.html',";
const KEEP = "keep: { '/api/*': { how: 'network-first', days: 7 } },";
const CONFIG = `import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  pwa: {
    ${ICON}
    ${OFFLINE}
    ${KEEP}
  },
});`;

const plugin = (marked: string) =>
  card(
    'vite.config.ts',
    `import { okeru } from '@okeru/pwa/vite';\n\nexport default defineConfig({ plugins: [${marked}] });`,
    'low',
  );
const call = (marked: string) =>
  card('src/main.ts', `import { startPwa } from '@okeru/pwa';\n\n${marked}`, 'low');

async function shoot(locale: Locale, apps: SettingsApps, mistake: string): Promise<void> {
  const mark = await inline(join(IMAGES, 'icon.svg'), 'image/svg+xml');
  const icon = await inline(join(ROOT, 'examples/memo/public/icon.png'), 'image/png');
  const set = await openSettingsSet(locale, apps);
  const { film, wait, say, big, note, wide } = set;
  const config = (...marked: string[]) =>
    wide(
      card(
        'okeru.config.ts',
        marked.reduce((code, one) => code.replace(one, `〔${one}〕`), CONFIG),
      ),
    );

  await film('lang', locale);
  await film(
    'html',
    'title',
    `<img src="${mark}" alt=""><small>${{ ja: '書く場所と、書き方', en: 'Where to write them, and how' }[locale]}</small><b>${{ ja: '@okeru/pwa の設定', en: '@okeru/pwa settings' }[locale]}</b>`,
  );
  await film('show', 'wide', true);
  const file = join(IMAGES, locale === 'en' ? '' : locale, 'demo/settings');
  await set.poster(`${file}.jpg`);
  await set.start();

  await say({
    ja: 'okeru pwa の設定のしかたを、説明します。',
    en: 'This is how you set up @okeru/pwa.',
  });
  await film('set', 'title', 'gone', true);
  await wait(500);

  // 設定なし
  await wide(plugin('okeru()'), call('startPwa();'));
  await say(
    {
      ja: '設定を書かなくても動きます。|プラグインを追加して、|startPwa を呼び出すだけです。',
      en: 'It works without any settings:| add the plugin| and call startPwa().',
    },
    () => wide(plugin('〔okeru()〕'), call('startPwa();')),
    () => wide(plugin('〔okeru()〕'), call('〔startPwa();〕')),
  );
  await wait(700);

  // 2 つの場所
  const place = (name: string, when: Text, what: Text): string =>
    `<div class="place"><code>${name}</code><b>${when[locale]}</b><span>${what[locale]}</span></div>`;
  const first = place(
    'okeru.config.ts',
    { ja: 'ビルドするときの設定', en: 'For the build' },
    {
      ja: 'アイコン、オフライン用のページ、<br>キャッシュする API など',
      en: 'The icon, the offline page,<br>which API answers to keep, …',
    },
  );
  const second = place(
    'startPwa({ … })',
    { ja: 'アプリを開いている間の設定', en: 'While the app is open' },
    {
      ja: '更新を確認する間隔、<br>自動で切り替えるタイミング',
      en: 'How often to look for updates,<br>when to switch by itself',
    },
  );
  await wide(
    big({ ja: '設定を書く場所は 2 つ', en: 'Two places for settings' }),
    '<div class="places" id="places"></div>',
  );
  await say(
    {
      ja: '変えたいことがあるときに書く場所は、2 つあります。|ビルドするときの設定と、|アプリを開いている間の設定です。',
      en: 'To change something, there are two places:| one for the build,| and one for the app while it is open.',
    },
    () => film('add', 'places', first),
    () => film('add', 'places', second),
  );
  await wait(1000);

  // okeru.config.ts
  await say(
    {
      ja: '1 つ目は、|okeru.config.ts です。|package.json と同じフォルダーに置きます。',
      en: 'The first is| okeru.config.ts.| It goes beside your package.json.',
    },
    () => wide(card({ ja: 'アプリのフォルダー', en: 'Your app' }[locale], 'package.json', 'low')),
    () =>
      wide(
        card(
          { ja: 'アプリのフォルダー', en: 'Your app' }[locale],
          'package.json\nvite.config.ts\n〔okeru.config.ts〕\nsrc/\n  main.ts',
          'low',
        ),
      ),
  );
  await wait(500);
  await config();
  await say(
    {
      ja: 'defineConfig の中の、|pwa という所に、使いたい設定だけを書きます。',
      en: 'Inside defineConfig,| under pwa, write only what you need.',
    },
    () => config('pwa: {'),
  );
  await say(
    {
      ja: 'この例で指定しているのは、|アイコンにする画像と、|オフライン用のページと、|キャッシュする API です。',
      en: 'This one sets| the picture for the icon,| the page to show offline,| and the API answers to keep.',
    },
    () => config(ICON),
    () => config(OFFLINE),
    () => config(KEEP),
  );
  await wait(700);
  await say(
    {
      ja: '書き間違えると、|ビルドが止まり、|どこが間違っているのかを表示します。',
      en: 'If something is wrong,| the build stops| and tells you where.',
    },
    () => wide(card('okeru.config.ts', KEEP.replace('days: 7', "〔days: '7'〕"), 'low')),
    () => film('add', 'wide', card('Terminal', `$ bun run build\n…\n${mistake}`, 'dark low')),
  );
  await wait(1500);

  // startPwa()
  await say(
    {
      ja: '2 つ目は、|startPwa です。画面のコードで呼び出します。|更新の設定は、こちらに書きます。',
      en: 'The second is startPwa(),| in the code of your page.| Updates are set here.',
    },
    () =>
      wide(
        card(
          'src/main.ts',
          "import { startPwa } from '@okeru/pwa';\n\nstartPwa(〔{ every: 10 }〕);",
          'low',
        ),
      ),
    () =>
      film(
        'add',
        'wide',
        note({
          ja: 'okeru.config.ts には書けません',
          en: 'These do not go in okeru.config.ts',
        }),
      ),
  );
  await wait(800);
  await showUpdates(set, locale, apps, icon);
  await wait(1200);
  await film(
    'html',
    'end',
    `<img src="${mark}" alt=""><b>@okeru/pwa</b><small>aozame-io.github.io/okeru</small>`,
  );
  await film('set', 'end', 'gone', false);
  await say({
    ja: 'まずは設定なしで始めて、必要になったら書き足してください。',
    en: 'Start without settings, and add them when you need them.',
  });
  await wait(1200);

  await set.save(`${file}.mp4`);
  await set.close();
}

const mistake = await tryConfig(CONFIG, CONFIG.replace('days: 7', "days: '7'"));
const wanted = process.argv.slice(2);
// 同時に撮ると、動きと声がずれる
await (['ja', 'en'] as const)
  .filter((locale) => wanted.length === 0 || wanted.includes(locale))
  .reduce(async (before, locale) => {
    await before;
    const { apps, remove } = await buildSettingsApps(locale);
    try {
      await shoot(locale, apps, mistake);
    } finally {
      await remove();
    }
  }, Promise.resolve());
