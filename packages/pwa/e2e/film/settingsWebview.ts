/**
 * @okeru/webview の設定のしかたの動画（docs/images/demo/webview-settings.mp4 と、docs/images/ja/demo/ の同じ名前）を撮る:
 * `mise run site:film:webview:settings`。舞台は紹介の動画（webview.ts）と同じで、中のデスクトップとアプリは本物。
 * 動画に出す設定ファイルで本当にアプリとインストーラーを作り、コマンドが出した行をそのまま映す。
 * Linux だけで撮れる。`ja` か `en` を渡すと、その言語だけを撮る。
 */
import { join } from 'node:path';

import type { Locale } from './apps';
import { card, inline } from './draw';
import {
  ALLOW,
  CONFIG,
  ID,
  INSTALLER,
  make,
  MISTAKE,
  PAGE,
  type Said,
} from './settingsWebviewApps';
import type { Text } from './stage';
import { buildWindowApps, type WindowApps } from './windowApps';
import { openWindowSet } from './windowSet';

const IMAGES = join(import.meta.dir, '../../../../docs/images');

const vite = (marked: string): string =>
  card(
    'vite.config.ts',
    `import { okeru } from '@okeru/pwa/vite';\nimport { webview } from '@okeru/webview/vite';\n\nexport default defineConfig({ plugins: [okeru(), ${marked}] });`,
    'low',
  );

async function shoot(locale: Locale, apps: WindowApps, made: Said): Promise<void> {
  const set = await openWindowSet(locale, apps);
  const { page, desk, film, wait, say, side, more, big, note, terminal, leave } = set;
  const mark = await inline(join(IMAGES, 'icon.svg'), 'image/svg+xml');
  const wide = (...parts: string[]) => film('html', 'wide', parts.join(''));
  const config = (marked: string[], ...below: string[]) =>
    wide(
      card(
        'okeru.config.ts',
        marked.reduce((code, one) => code.replace(one, `〔${one}〕`), CONFIG),
        'long',
      ),
      ...below,
    );
  const folder = (marked: string): string =>
    card(
      { ja: 'アプリのフォルダー', en: 'Your app' }[locale],
      `package.json\nvite.config.ts\n${marked}dist/`,
      'low',
    );
  const row = (code: string, what: Text): string =>
    `<div><code>${code}</code><span>${what[locale]}</span></div>`;

  await film('lang', locale);
  await film('set', 'side', 'narrow', true);
  await film(
    'html',
    'title',
    `<img src="${mark}" alt=""><small>${{ ja: '書く場所と、書き方', en: 'Where to write them, and how' }[locale]}</small><b>${{ ja: '@okeru/webview の設定', en: '@okeru/webview settings' }[locale]}</b>`,
  );
  await film('src', 'live', '/live');
  await Promise.all(['laptop', 'foot'].map((id) => film('show', id, true)));
  await film('set', 'laptop', 'left', true);
  await film('show', 'phone', false);
  const command =
    '$ bunx @okeru/webview dist \\\n    --id io.example.memo \\\n    --allow shortcuts';
  await terminal(command);
  await film('show', 'wide', true);

  const file = join(IMAGES, locale === 'en' ? '' : locale, 'demo/webview-settings');
  await set.poster(`${file}.jpg`);
  await set.start();
  await say({
    ja: 'okeru webview の設定のしかたを、説明します。',
    en: 'This is how you set up @okeru/webview.',
  });
  await film('set', 'title', 'gone', true);
  await wait(500);

  // コマンドから、設定ファイルへ
  await say({
    ja: 'アプリは、コマンドだけでも作れます。でも、オプションを毎回書くのは大変です。',
    en: 'One command makes the app. But writing the options every time is a chore.',
  });
  await wide(folder(''));
  await say(
    {
      ja: 'そこで、|okeru.config.ts にまとめます。置く場所は、package.json と同じフォルダーです。',
      en: 'So put them| into okeru.config.ts, beside your package.json.',
    },
    () => wide(folder('〔okeru.config.ts〕\n')),
  );
  await wait(400);

  // 書き方
  await config([]);
  await say(
    {
      ja: 'defineConfig の中の、|webview という所に、使いたい設定だけを書きます。',
      en: 'Inside defineConfig,| under webview, write only what you need.',
    },
    () => config(['webview: {']),
  );
  await say(
    {
      ja: '|page は、ビルドで出力したフォルダーです。',
      en: '|“page” is the folder that you have built.',
    },
    () => config([PAGE]),
  );
  await say(
    {
      ja: '|id は、ほかのアプリと重ならない名前です。|アプリを配ったあとは、変えないでください。',
      en: '|“id” is what the app is called among all apps.| Do not change it once people have the app.',
    },
    () => config([ID]),
    () =>
      more(
        'wide',
        note({
          ja: 'アプリが保存したデータは、id で見つけるためです',
          en: 'What the app stores is found by it',
        }),
      ),
  );
  await wait(500);
  await say(
    {
      ja: '|allow には、アプリで使う機能を書きます。|カメラや通知などは、ここに書いたものだけが使えます。',
      en: '|“allow” is what the app uses.| The camera, notifications and the like work only if they are here.',
    },
    () => config([ALLOW]),
    () =>
      more(
        'wide',
        note({
          ja: 'camera・clipboard・location・login・microphone・notifications・screen・shortcuts・tray',
          en: 'camera, clipboard, location, login, microphone, notifications, screen, shortcuts, tray',
        }),
      ),
  );
  await wait(900);

  // 作って、開く
  const run = '$ bunx okeru-webview';
  await terminal(run);
  await say(
    {
      ja: 'あとは、オプションなしで実行すれば、|アプリができます。',
      en: 'Now run it without any options,| and there is the app.',
    },
    () => terminal(run, made.pack),
  );
  await wait(500);
  await film('show', 'wide', false);
  await side(
    big({ ja: '設定ファイルだけで<wbr>作ったアプリ', en: 'Made from the file alone' }),
    note({ ja: 'Linux で実際に動かした画面です', en: 'This is the real app, on Linux' }),
  );
  await say(
    {
      ja: '|名前とアイコンは、Web アプリのマニフェストから読み取ります。',
      en: '|The name and the icon come from the manifest of the web app.',
    },
    () => set.openApp(),
  );
  await wait(500);
  desk.start(apps.other);
  await desk.waitForWindow(apps.names.other);
  await leave();
  await side(
    big({ ja: 'allow に書いた機能', en: 'What “allow” lets it do' }),
    card('okeru.config.ts', `〔${ALLOW}〕`),
  );
  await say(
    {
      ja: 'ショートカットを許可したので、ほかのアプリを使っているときでも、|キーを押せば呼び出せます。',
      en: 'Shortcuts are allowed, so even while another app is in front,| the keys bring this one back.',
    },
    async () => {
      await more('side', '<div><kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Space</kbd></div>');
      await wait(500);
      await desk.key('ctrl+shift+space');
    },
  );
  await wait(1200);

  // まちがい
  await wide(card('okeru.config.ts', `〔${MISTAKE}〕`, 'low'));
  await film('show', 'wide', true);
  await say(
    {
      ja: '書き間違えると、アプリは作られず、|どこが間違っているのかを表示します。',
      en: 'If something is wrong, no app is made,| and it tells you where.',
    },
    () => more('wide', card('Terminal', `${run}\n${made.mistake}`, 'dark low')),
  );
  await wait(1500);

  // インストーラー
  await config([INSTALLER]);
  await say({
    ja: 'インストーラーの設定も、同じファイルに書けます。',
    en: 'The installer is set in the same file.',
  });
  await say(
    {
      ja: 'maker はアプリの作成者です。|choices を true にすると、インストール方法を選べるようになります。',
      en: '“maker” is who makes the app.| With “choices”, people can choose how to install it.',
    },
    () =>
      more(
        'wide',
        note({
          ja: 'choices は、macOS と Windows で使えます',
          en: '“choices” works on macOS and Windows',
        }),
      ),
  );
  const installer = '$ bunx okeru-webview installer';
  await terminal(installer);
  await say(
    {
      ja: 'こちらも、|オプションなしで作れます。',
      en: 'This one needs| no options either.',
    },
    () => terminal(installer, made.installer),
  );
  await wait(900);

  // Vite
  await wide(vite('webview()'));
  await say(
    {
      ja: 'Vite を使っているなら、|プラグインを追加すると、|ビルドのたびにアプリも作られます。',
      en: 'With Vite,| add the plugin,| and every build makes the app too.',
    },
    () => wide(vite('〔webview()〕')),
    () => more('wide', card('Terminal', '$ bun run build', 'dark low')),
  );
  await more(
    'wide',
    note({
      ja: 'okeru() のあとに書きます。インストーラーは、別のコマンドで作ります',
      en: 'Put it after okeru(). The installer stays a command of its own',
    }),
  );
  await wait(1000);
  await say({
    ja: '同じ設定をコマンドやプラグインにも書いたときは、そちらが優先されます。',
    en: 'What you tell the command or the plugin goes before the file.',
  });
  await wait(500);

  // まとめ
  await wide(
    `<div class="rows">${[
      row('page', { ja: 'ビルドで出力したフォルダー', en: 'The folder that you have built' }),
      row('id', { ja: 'ほかのアプリと重ならない名前', en: 'What it is called among all apps' }),
      row('allow', { ja: 'アプリで使う機能', en: 'What the app uses' }),
      row('installer', { ja: 'インストーラーの設定', en: 'The installer' }),
    ].join('')}</div>`,
  );
  await say({
    ja: 'まずは page と id だけを書いて、必要になったら書き足してください。',
    en: 'Start with “page” and “id”, and add the others when you need them.',
  });
  await wait(900);
  await film(
    'html',
    'end',
    `<img src="${mark}" alt=""><b>@okeru/webview</b><small>aozame-io.github.io/okeru</small>`,
  );
  await film('set', 'end', 'gone', false);
  await say({ ja: 'ほかの設定は、ガイドをご覧ください。', en: 'The guide has all the rest.' });
  await wait(1200);

  await set.save(`${file}.mp4`);
  await page.close();
  await set.close();
}

const wanted = process.argv.slice(2);
// 同時に撮ると、動きと声がずれる
await (['ja', 'en'] as const)
  .filter((locale) => wanted.length === 0 || wanted.includes(locale))
  .reduce(async (before, locale) => {
    await before;
    const apps = await buildWindowApps(locale);
    try {
      await shoot(locale, apps, await make(apps));
    } finally {
      await apps.remove();
    }
  }, Promise.resolve());
