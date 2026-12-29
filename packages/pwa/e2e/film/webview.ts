/**
 * @okeru/webview の紹介の動画（docs/images/demo/webview.mp4 と、docs/images/ja/demo/webview.mp4）を撮る:
 * `mise run site:film:webview`。
 *
 * パソコンの枠は絵で、中のデスクトップは本物。アプリも本物のコマンドで作り、本物のウィンドウをマウスとキーで動かす（desk.ts）。
 * Linux だけで撮れる。声は日本語だけ。`ja` か `en` を渡すと、その言語だけを撮る。
 */
import { join } from 'node:path';

import type { Locale } from './apps';
import { card, inline } from './draw';
import { rivals, versus } from './versus';
import { buildWindowApps, type WindowApps } from './windowApps';
import { CLOSE, FIELD, KEEP, MENU, openWindowSet, SAVE } from './windowSet';

const IMAGES = join(import.meta.dir, '../../../../docs/images');
const chip = (text: string): string => `<div class="chip">${text}</div>`;

async function shoot(locale: Locale, apps: WindowApps): Promise<void> {
  const set = await openWindowSet(locale, apps);
  const { page, desk, film, wait, say, side, more, big, note, terminal, press, leave } = set;
  const { app, other, saved } = apps.names;
  const mark = await inline(join(IMAGES, 'icon.svg'), 'image/svg+xml');

  await film('lang', locale);
  await film('set', 'side', 'narrow', true);
  await film(
    'html',
    'title',
    `<img src="${mark}" alt=""><small>${{ ja: 'デスクトップアプリを簡単に作れるライブラリ', en: 'A library that makes it easy to build a desktop app' }[locale]}</small><b>${{ ja: '@okeru/webview のご紹介', en: 'Introducing @okeru/webview' }[locale]}</b>`,
  );
  await film('src', 'live', '/live');
  await more('browser', '<iframe src="/"></iframe>');
  await Promise.all(['laptop', 'foot', 'browser'].map((id) => film('show', id, true)));
  await page.frameLocator('#browser iframe').getByRole('textbox').waitFor();
  await film('show', 'phone', false);

  await set.start();
  await say({
    ja: 'okeru webview は、Web アプリからデスクトップアプリを簡単に作れるライブラリです。',
    en: '@okeru/webview is a library that makes it easy to turn a web app into a desktop app.',
  });
  await film('set', 'title', 'gone', true);
  await wait(500);

  // 作る
  await say({
    ja: 'これは、ブラウザで開いた、メモの Web アプリです。',
    en: 'Here is a web app in a browser: a small one, for notes.',
  });
  await wait(300);
  const install = '$ bun add -d @okeru/webview';
  const pack = '$ bunx @okeru/webview dist --id io.example.memo';
  await terminal('$ ');
  await film('show', 'wide', true);
  await say(
    {
      ja: 'パッケージを|入れて、ビルドで出力したフォルダーを|指定すると、デスクトップアプリが|できます。',
      en: 'Install| the package, name the folder| that you have built, and there is| the desktop app.',
    },
    () => terminal(install),
    () => terminal(install, pack),
    () => terminal(install, pack, apps.said.pack),
  );
  await wait(600);

  // 開く
  await film('show', 'browser', false);
  await film('set', 'laptop', 'left', true);
  await film('show', 'wide', false);
  await wait(700);
  await say(
    {
      ja: 'できたアプリを|開くと、|専用のウィンドウで表示されます。',
      en: 'Open the app,| and it is there| in a window of its own.',
    },
    () => set.openApp(),
    () =>
      side(
        big({ ja: '専用の<wbr>ウィンドウで開く', en: 'A window of its own' }),
        note({ ja: 'Linux で実際に動かした画面です', en: 'This is the real app, on Linux' }),
      ),
  );
  const size = (apps.size / 1e6).toFixed(1);
  await say(
    {
      ja: 'ページの表示には、OS の WebView を|使います。ブラウザを同梱しないので、サイズも小さめです。',
      en: 'The system already has a web view for the page,| so no browser is packed with it, and it stays small.',
    },
    () =>
      more(
        'side',
        chip(
          {
            ja: `表示用のプログラムは ${size} MB`,
            en: `The window itself is ${size} MB`,
          }[locale],
        ),
      ),
  );
  await wait(400);

  // ほかのツールとの比べ。勝っていない所も書く
  await film('html', 'wide', rivals(locale));
  await film('show', 'wide', true);
  await say({
    ja: '同じように WebView を使う Tauri と、ブラウザを丸ごと同梱する Electron と、比べてみました。',
    en: 'Tauri uses the web view of the system too, and Electron packs a whole browser. Here is how they compare.',
  });
  await film('html', 'wide', versus(locale, 'size'));
  await say({
    ja: 'ほぼ空のアプリなら、インストーラーは、okeru がいちばん小さくなりました。',
    en: 'For a nearly empty app, the installer is the smallest with okeru.',
  });
  await wait(1200);
  await film('html', 'wide', versus(locale, 'time'));
  await say({
    ja: 'Rust のビルドがないので、アプリの作り直しも速く終わります。',
    en: 'There is no Rust to build, so making the app again is quick, too.',
  });
  await wait(1500);
  await film('show', 'wide', false);

  // 残る
  await side(big({ ja: '閉じても残る', en: 'It remembers' }));
  const dialog = { ja: '保存', en: 'Save' }[locale];
  const text = { ja: '牛乳を買う', en: 'Buy milk' }[locale];
  await say(
    {
      ja: 'メモを|書いて「残す」を押し、|ウィンドウを閉じます。',
      en: 'Write| a note, press Save to keep it on this computer,| and close the window.',
    },
    async () => {
      await press(FIELD);
      await desk.type(text);
      await press(KEEP);
      await wait(500);
    },
    async () => {
      await press(CLOSE);
      await desk.waitForClose(app);
      await leave();
    },
  );
  await say(
    {
      ja: 'もう一度|開くと、メモも、ウィンドウの位置も、そのままです。',
      en: 'Open it again,| and the note is there, in the same place on the screen.',
    },
    () => set.openAgain(),
  );
  await wait(900);

  // メニューとファイル
  await side(big({ ja: 'メニューを付ける', en: 'A menu' }));
  await say(
    {
      ja: 'ウィンドウのメニューは、|数行のコードで付けられます。',
      en: 'A few lines| give the window a menu.',
    },
    () => more('side', card('window.ts', apps.code.menu)),
  );
  await say(
    {
      ja: '「保存」を|選ぶと、OS の保存ダイアログが開きます。',
      en: 'Choose Save,| and the dialog of the system opens.',
    },
    async () => {
      await press(MENU);
      await wait(600);
      await press(SAVE);
      await desk.waitForWindow(dialog);
    },
  );
  await say(
    {
      ja: 'ファイルは、|Chrome や Edge と同じ API で読み書きできます。',
      en: 'Files work| under the same names as in Chrome and Edge.',
    },
    () =>
      side(
        big({ ja: 'ファイルに保存する', en: 'Save to a file' }),
        card('window.ts', apps.code.save),
      ),
  );
  await desk.key('Return');
  await desk.waitForClose(dialog);
  await wait(400);
  const written = await Bun.file(join(desk.folder, saved)).text();
  if (written !== text) throw new Error(`保存した中身が違う: ${written}`);
  await more('side', chip({ ja: `${saved} に保存した`, en: `Saved to ${saved}` }[locale]));
  await wait(1300);

  // どこでも効くキー
  await side(big({ ja: 'どこからでも呼び出す', en: 'Call it from anywhere' }));
  desk.start(apps.other);
  await desk.waitForWindow(other);
  await leave();
  await say(
    {
      ja: 'ほかのアプリを使っているときでも、|ショートカットキーを|押せば、すぐに呼び出せます。',
      en: 'While another app is in front,| one shortcut| brings yours back.',
    },
    () => more('side', card('window.ts', apps.code.keys)),
    async () => {
      await more(
        'side',
        '<div><kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Space</kbd></div>',
        note({ ja: 'Linux では X11 のみ対応', en: 'On Linux, with X11 only' }),
      );
      await wait(500);
      await desk.key('ctrl+shift+space');
    },
  );
  await wait(1000);

  // 許可
  await side(big({ ja: 'カメラなどは許可制', en: 'The camera and others: only if allowed' }));
  await say(
    {
      ja: 'グローバルショートカットやカメラなどは、|アプリを作るときに許可したものだけが使えます。',
      en: 'Global shortcuts, the camera and the like| work only if you allowed them when you made the app.',
    },
    () =>
      more(
        'side',
        card(
          'Terminal',
          '$ bunx @okeru/webview dist \\\n    --id io.example.memo \\\n    〔--allow shortcuts〕',
          'dark',
        ),
      ),
  );
  await wait(900);

  // 配る
  const installer = '$ bunx @okeru/webview installer native';
  await terminal(installer);
  await film('show', 'wide', true);
  await say(
    {
      ja: 'インストーラーも、|コマンド 1 つで作れます。',
      en: 'One more command| makes the installer.',
    },
    () => terminal(installer, apps.said.installer),
  );
  const systems = [
    ['macOS', '.dmg'],
    ['Windows', '-setup.exe'],
    ['Linux', '.deb'],
  ];
  await say(
    {
      ja: '対応しているのは、|macOS、Windows、Linux です。',
      en: 'It works| on macOS, Windows and Linux.',
    },
    () =>
      film(
        'html',
        'wide',
        `<div class="grid">${systems.map(([name, file], at) => `<div style="animation-delay:${String(at * 150)}ms">${name}<small>${file}</small></div>`).join('')}</div>${note(
          {
            ja: 'アプリとインストーラーは、それぞれの OS で作ります。macOS と Windows では、配布の前に署名が必要です（macOS は公証も）',
            en: 'Each is made on its own system. On macOS and Windows, sign the app before you hand it out (and notarize it for macOS)',
          },
        )}`,
      ),
  );
  await wait(1500);

  await film(
    'html',
    'end',
    `<img src="${mark}" alt=""><b>@okeru/webview</b><code>bun add -d @okeru/webview</code><small>aozame-io.github.io/okeru</small>`,
  );
  await film('set', 'end', 'gone', false);
  await say({
    ja: '詳しい使い方は、ガイドをご覧ください。',
    en: 'The guide has all the rest.',
  });
  await wait(1200);

  await set.save(join(IMAGES, locale === 'en' ? '' : locale, 'demo/webview.mp4'));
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
      await shoot(locale, apps);
    } finally {
      await apps.remove();
    }
  }, Promise.resolve());
