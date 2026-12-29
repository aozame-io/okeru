/**
 * okeru の紹介の動画（docs/images/demo/about.mp4 と、docs/images/ja/demo/about.mp4）を撮る: `mise run site:film`。
 *
 * 端末の枠とホーム画面は絵で、中のアプリは本物（examples/memo をその場でビルドしたもの）。つながらないとき・更新は、
 * 本物のサービスワーカーが動いた画面を撮る。声は日本語だけ。`ja` か `en` を渡すと、その言語だけを撮る。
 */
import { join } from 'node:path';

import { buildApps, type Apps, type Locale } from './apps';
import { BASE, openSet, type Text } from './set';

const ROOT = join(import.meta.dir, '../../../..');
const IMAGES = join(ROOT, 'docs/images');

const FRAMEWORKS = 'React,Preact,Vue,Svelte,hono,Next.js,Astro,SvelteKit,Nuxt'.split(',');

const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
/** 〔〕で囲んだ所に印を付ける */
const card = (name: string, code: string, look = ''): string =>
  `<div class="card ${look}"><header>${name}</header><pre>${escape(code).replaceAll('〔', '<mark>').replaceAll('〕', '</mark>')}</pre></div>`;

const inline = async (file: string, type: string): Promise<string> => {
  const bytes = await Bun.file(file).bytes();
  return `data:${type};base64,${bytes.toBase64()}`;
};

async function shoot(locale: Locale, apps: Apps): Promise<void> {
  const mark = await inline(join(IMAGES, 'icon.svg'), 'image/svg+xml');
  const icon = await inline(join(ROOT, 'examples/memo/public/icon.png'), 'image/png');
  const desktop = await inline(join(IMAGES, 'window.png'), 'image/png');
  const set = await openSet(locale, apps);
  const { page, inside, bareUrl, film, wait, tap, type, connect, say, publish } = set;
  const side = async (...cards: string[]): Promise<void> => {
    await film('html', 'side', cards.join(''));
  };
  const big = (text: Text): string => `<div class="big">${text[locale]}</div>`;
  const note = (text: Text): string => `<div class="note">${text[locale]}</div>`;
  const chip = (text: Text, look = ''): string => `<div class="chip ${look}">${text[locale]}</div>`;

  await film('lang', locale);
  await film(
    'html',
    'title',
    `<img src="${mark}" alt=""><small>${{ ja: 'Web アプリを、ユーザーの端末に置く', en: "Put your web app on people's devices" }[locale]}</small><b>${{ ja: 'okeru のご紹介', en: 'Introducing okeru' }[locale]}</b>`,
  );
  await film(
    'html',
    'failed',
    `<b>⚠</b><span>${{ ja: 'インターネットに接続されていません', en: 'No internet connection' }[locale]}</span>`,
  );
  await film('open', bareUrl);
  await inside.getByRole('textbox').waitFor();

  await set.start();

  await say({
    ja: 'Web アプリを、ユーザーの端末に置けるようにする、okeru をご紹介します。',
    en: "okeru puts your web app on people's devices.",
  });
  await film('set', 'title', 'gone', true);
  await wait(500);

  // okeru なし
  await say({
    ja: 'これは、小さなメモの Web アプリです。',
    en: 'Here is a web app: a small one, for notes.',
  });
  await say(
    {
      ja: 'オフラインのときに|開くと|、使えません。',
      en: 'Without a network,| it does not| open at all.',
    },
    () => connect(false),
    async () => {
      await tap(page.locator('#reload'));
      // 本当に開けないことを確かめてから、ブラウザが出すまちがいの画面の代わりの絵を出す
      const opened = await page.request.get(bareUrl).catch(() => undefined);
      if (opened !== undefined) throw new Error('okeru なしのアプリが開いてしまう');
      await film('close');
      await film('show', 'failed', true);
    },
  );
  await wait(900);

  // 入れ方
  await say(
    { ja: 'okeru を入れると、|これが変わります。', en: 'With okeru,| that changes.' },
    async () => {
      await film('set', 'phone', 'center', false);
      await wait(500);
    },
  );
  await say(
    {
      ja: 'まず、|パッケージを入れて、|アイコンにする画像を 1 枚置きます。',
      en: 'First,| install the package| and add one picture for the icon.',
    },
    () => side(card('Terminal', '$ npm install -D @okeru/pwa', 'dark')),
    () =>
      film(
        'add',
        'side',
        `<div class="card icon"><img src="${icon}" alt=""><span>icon.png</span></div>`,
      ),
  );
  await say(
    {
      ja: 'あとは、|2 つのファイルに|書き足すだけです。',
      en: 'Then add| a few lines| to two files.',
    },
    () =>
      side(
        card(
          'vite.config.ts',
          "〔import { okeru } from '@okeru/pwa/vite';〕\n\nexport default defineConfig({\n  plugins: [svelte(), 〔okeru()〕],\n});",
        ),
      ),
    () =>
      film(
        'add',
        'side',
        card('main.ts', "〔import { startPwa } from '@okeru/pwa';〕\n\n〔startPwa();〕"),
      ),
  );
  await wait(700);
  await say(
    {
      ja: 'オフラインで動かすためのサービスワーカーは、|ビルドのときに okeru が作ります。',
      en: 'The part that works offline| is made by okeru when you build.',
    },
    () =>
      side(
        card('Terminal', `$ npm run build\n…\n${apps.report[0] ?? ''}`, 'dark'),
        note({
          ja: '自分で書く必要はありません',
          en: 'You write no service worker yourself',
        }),
      ),
  );
  await wait(600);

  // インストールして開く
  await film('show', 'failed', false);
  await connect(true);
  await film('show', 'bar', false);
  await film('show', 'home', true);
  await page.locator('#app img').evaluate((image, src) => {
    image.setAttribute('src', src);
  }, icon);
  await page.locator('#app span').evaluate(
    (label, name) => {
      label.textContent = name;
    },
    locale === 'ja' ? 'メモ' : 'Notes',
  );
  await side(
    big({ ja: 'ホーム画面に置ける', en: 'It goes on the home screen' }),
    note({ ja: 'ホーム画面はイメージです', en: 'The home screen is an illustration' }),
  );
  const app = page.locator('#app');
  const launch = async (): Promise<void> => {
    await tap(app);
    await film('open', BASE, true);
    await inside.getByRole('textbox').waitFor();
  };
  await say(
    {
      ja: 'すると、|ホーム画面にアイコンを置けて、|押すと、アプリとして開きます。',
      en: 'Now it can have| an icon on the home screen,| and opens like an app.',
    },
    async () => {
      await film('show', 'app', true);
      await film('set', 'app', 'drop', true);
    },
    launch,
  );
  // 最初に開いたときに、サービスワーカーがファイルを残し終えるのを待つ
  await page.waitForFunction(async () => {
    const found = await navigator.serviceWorker.getRegistration('/memo/');
    return found?.active?.state === 'activated';
  });
  await wait(400);

  // つながらないとき
  await film('close');
  await side(big({ ja: 'オフラインでも開く', en: 'It opens without a network' }));
  await say(
    {
      ja: 'もう一度、|オフラインにして、|開いてみます。',
      en: 'Cut the network| again,| and open it.',
    },
    async () => {
      await connect(false);
      await film('add', 'side', chip({ ja: 'オフライン', en: 'No network' }, 'off'));
    },
    launch,
  );
  await say({ ja: '今度は、ちゃんと開きました。', en: 'This time, it opens.' });
  await say(
    { ja: 'メモを|書いて、残すこともできます。', en: 'You can| write a note and save it too.' },
    async () => {
      await tap(inside.getByRole('textbox'));
      await type({ ja: '牛乳を買う', en: 'Buy milk' });
      await tap(inside.locator('form button'));
    },
  );
  await wait(700);

  // 更新
  await connect(true);
  await side(big({ ja: '更新しても、入力が消えない', en: 'Updates lose no input' }));
  await say(
    {
      ja: '次は、更新です。|メモを書いている途中で、|新しいバージョンを公開しました。',
      en: 'Next, updates.| While someone is writing a note,| you publish a new version.',
    },
    async () => {
      await tap(inside.getByRole('textbox'));
      await type({ ja: '金曜日の 19 時に', en: 'Dinner on Friday' });
    },
    async () => {
      await film(
        'add',
        'side',
        chip({ ja: '新しいバージョンを公開した', en: 'A new version is published' }),
      );
      await publish();
    },
  );
  await say(
    {
      ja: '入力は、消えません。|okeru は、ページを勝手に再読み込みしないからです。',
      en: 'Nothing typed is lost,| because okeru never reloads the page by itself.',
    },
    () => type({ ja: '、駅で待ち合わせ', en: ' at 7, at the station' }),
  );
  await say(
    {
      ja: '書き終わってから、|更新のボタンを押すと、|新しいバージョンになります。',
      en: 'Save the note first,| then press Update,| and the new version is there.',
    },
    () => tap(inside.locator('form button')),
    async () => {
      await tap(inside.locator('.news button'));
      await inside.locator('h1 small').waitFor();
    },
  );
  await wait(1100);

  // フレームワーク、パソコンの窓
  await film('html', 'wide', '');
  await film('show', 'wide', true);
  await film(
    'html',
    'wide',
    `<div class="grid">${FRAMEWORKS.map((name, at) => `<div style="animation-delay:${String(at * 90)}ms">${name}</div>`).join('')}</div>${note({ ja: 'どれも、変更のたびに実際のアプリでテストしています', en: 'Each is tested with a real app on every change' })}`,
  );
  await say({
    ja: '使い方は、何で作ったアプリでも、ほとんど同じです。',
    en: 'It works much the same, whatever the app is built with.',
  });
  await film(
    'html',
    'wide',
    `<img class="window" src="${desktop}" alt=""><div class="note"><b>@okeru/webview</b>　macOS・Windows・Linux</div>`,
  );
  await say({
    ja: '同じアプリを、専用のウィンドウで開く、デスクトップアプリにすることもできます。',
    en: 'The same app can also open in its own window on a computer.',
  });

  await film(
    'html',
    'end',
    `<img src="${mark}" alt=""><b>okeru</b><code>npm install -D @okeru/pwa</code><small>aozame-io.github.io/okeru</small>`,
  );
  await film('set', 'end', 'gone', false);
  await say({
    ja: 'okeru は、いま、アルファ版です。サンプルアプリは、スマートフォンですぐに試せます。',
    en: 'okeru is in alpha. The sample apps are ready to try on your phone.',
  });
  await wait(1200);

  await set.save(join(IMAGES, locale === 'en' ? '' : locale, 'demo/about.mp4'));
  await set.close();
}

const wanted = process.argv.slice(2);
// 同時に撮ると、動きと声がずれる
await (['ja', 'en'] as const)
  .filter((locale) => wanted.length === 0 || wanted.includes(locale))
  .reduce(async (before, locale) => {
    await before;
    const apps = await buildApps(locale);
    try {
      await shoot(locale, apps);
    } finally {
      await apps.remove();
    }
  }, Promise.resolve());
