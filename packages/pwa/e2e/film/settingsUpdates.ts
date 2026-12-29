/** okeru の設定の動画（settings.ts）のうち、startPwa() に書く更新の設定の場面。本物のアプリに、新しい版を本当に届ける */
import type { Locale } from './apps';
import { card } from './draw';
import type { SettingsApps, SettingsSet } from './settingsSet';
import type { Text } from './stage';

export async function showUpdates(
  set: SettingsSet,
  locale: Locale,
  apps: SettingsApps,
  icon: string,
): Promise<void> {
  const { page, film, wait, tap, type, say, sites, inside, newer } = set;
  const { big, note, chip, side, wide, row, open, settled, publish, stillOld } = set;

  // 何も指定しないとき
  await film('show', 'bar', false);
  await film('set', 'phone', 'center', false);
  await open(sites.quiet);
  await settled();
  await side(
    card('src/main.ts', 'startPwa();'),
    big({ ja: '何も指定しないとき', en: 'With nothing set' }),
  );
  await film('show', 'wide', false);
  await say(
    {
      ja: 'まず、何も指定しないときの動きです。|アプリを使っている間に、|新しいバージョンを公開しました。',
      en: 'First, with nothing set.| While someone uses the app,| you publish a new version.',
    },
    async () => {
      await tap(inside.getByRole('textbox'));
      await type({ ja: '金曜日の', en: 'Dinner on' });
    },
    async () => {
      await film(
        'add',
        'side',
        chip({ ja: '新しいバージョンを公開した', en: 'A new version is published' }),
      );
      await publish(sites.quiet, apps.quietNewer.folder);
    },
  );
  await say(
    {
      ja: 'アプリは裏で準備をしますが、|使っている途中では切り替わりません。',
      en: 'The app gets it ready in the background,| but does not switch while in use.',
    },
    () => type({ ja: ' 19 時に集合', en: ' Friday at 7' }),
  );
  await stillOld();
  await tap(inside.locator('form button'));
  await page.locator('#app img').evaluate((image, src) => {
    image.setAttribute('src', src);
  }, icon);
  await page.locator('#app span').evaluate(
    (label, name) => {
      label.textContent = name;
    },
    locale === 'ja' ? 'メモ' : 'Notes',
  );
  await film('show', 'app', true);
  await say(
    {
      ja: '次に|アプリを開いたとき、|または再読み込みしたときに、切り替わります。',
      en: 'It switches the next time| the app is opened,| or when the page is reloaded.',
    },
    async () => {
      await film('show', 'home', true);
      await film('close');
    },
    async () => {
      await tap(page.locator('#app'));
      await open(sites.quiet, true);
      await newer.waitFor();
    },
  );
  await wait(1200);

  // 確認と切り替え、every
  const step = (name: Text, what: Text): string =>
    `<div class="place"><b>${name[locale]}</b><span>${what[locale]}</span></div>`;
  await wide(
    big({ ja: '「確認する」と「切り替わる」は別', en: 'Looking is not switching' }),
    '<div class="places" id="places"></div>',
  );
  await film('show', 'wide', true);
  await say(
    {
      ja: 'ここで、|「確認する」ことと、|「切り替わる」ことは、別です。',
      en: 'Note that| looking for a new version| and switching to it are two things.',
    },
    () =>
      film(
        'add',
        'places',
        step(
          { ja: '確認する', en: 'Looking' },
          {
            ja: '新しいバージョンがあるか調べ、<br>あれば裏で準備する',
            en: 'Is there a new version?<br>If so, get it ready',
          },
        ),
      ),
    () =>
      film(
        'add',
        'places',
        step(
          { ja: '切り替わる', en: 'Switching' },
          {
            ja: '画面が<br>新しいバージョンになる',
            en: 'The page becomes<br>the new version',
          },
        ),
      ),
  );
  await wait(900);
  await wide(
    big({
      ja: 'every で変わるのは、確認する間隔だけ',
      en: '“every” only changes how often it looks',
    }),
    '<div class="rows" id="rows"></div>',
  );
  await say({
    ja: 'every で変わるのは、確認する間隔だけです。',
    en: 'The option “every” only changes how often it looks.',
  });
  await say(
    {
      ja: '|指定しなければ 60 分ごと、|10 と書くと 10 分ごとに確認します。|0 と書くと、開いたときと、戻ったときだけになります。',
      en: '|Left out, it is every 60 minutes.| With 10, every 10 minutes.| With 0, only when the app is opened or returned to.',
    },
    () => film('add', 'rows', row('startPwa()', { ja: '60 分ごと', en: 'Every 60 minutes' })),
    () =>
      film(
        'add',
        'rows',
        row('startPwa({ every: 10 })', { ja: '10 分ごと', en: 'Every 10 minutes' }),
      ),
    () =>
      film(
        'add',
        'rows',
        row('startPwa({ every: 0 })', {
          ja: '開いたときと、戻ったときだけ',
          en: 'Only when opened or returned to',
        }),
      ),
  );
  await film(
    'add',
    'wide',
    note({
      ja: '開いたときと戻ったときは、どの設定でも確認します（戻ったときは、前回から時間がたっている場合）',
      en: 'It always looks when opened, and when returned to after a while, whatever you set',
    }),
  );
  await wait(1800);

  // 更新ボタン
  await film('show', 'home', false);
  await open(sites.button);
  await settled();
  await side(
    card(
      'src/main.ts',
      "const pwa = 〔startPwa()〕;\nconst button = document.querySelector('button')!;\n\npwa.subscribe(({ ready }) => {\n  button.hidden = !ready;\n});\nbutton.addEventListener('click', () => {\n  pwa.update();\n});",
    ),
  );
  await film('show', 'wide', false);
  await say({
    ja: 'すぐに切り替えられるように、更新ボタンを付けることもできます。',
    en: 'You can also add a button, to switch right away.',
  });
  await say(
    {
      ja: '新しいバージョンが届くと、|ready が true になるので、|ボタンを表示します。',
      en: 'When a new version has arrived,| ready becomes true,| so show the button.',
    },
    () => publish(sites.button, apps.buttonNewer.folder),
    () => inside.locator('.news').waitFor(),
  );
  await say(
    {
      ja: 'ボタンが押されたら、|update を呼び出します。|これで、すぐに切り替わります。',
      en: 'When it is pressed,| call update(),| and the app switches at once.',
    },
    async () => {
      await tap(inside.locator('.news button'));
    },
    () => newer.waitFor(),
  );
  await film(
    'add',
    'side',
    note({ ja: 'ボタンは、なくてもかまいません', en: 'The button is optional' }),
  );
  await wait(1500);

  // reload
  await open(sites.alone);
  await settled();
  await side(
    card(
      'src/main.ts',
      "let touched = 0;\naddEventListener('pointerdown', () => {\n  touched = Date.now();\n});\n\nstartPwa({\n  〔reload: () => Date.now() - touched > 60_000,〕\n});",
    ),
  );
  await say({
    ja: '壁に掛けた画面のように、ボタンを押す人がいないときは、reload に関数を渡します。',
    en: 'For a screen on a wall, with nobody to press a button, give a function to “reload”.',
  });
  await say(
    {
      ja: 'この例では、|誰かが触ってから 1 分間は、false を返すので、|切り替わりません。',
      en: 'Here it gives false| for a minute after a touch,| so the page stays.',
    },
    async () => {
      await tap(inside.getByRole('textbox'));
      await publish(sites.alone, apps.aloneNewer.folder);
    },
    () =>
      film(
        'add',
        'side',
        chip({
          ja: '新しいバージョンを公開した',
          en: 'A new version is published',
        }),
      ),
  );
  await stillOld();
  await film(
    'add',
    'side',
    note({ ja: '動画では、待ち時間を短くしています', en: 'The wait is shortened in this video' }),
  );
  await say(
    {
      ja: '1 分たつと true を返し、|自動で切り替わります。',
      en: 'After that it gives true,| and the app switches by itself.',
    },
    () => newer.waitFor({ timeout: 20_000 }),
  );
  await say({
    ja: '保存していない入力は消えるので、使っている間は false を返してください。',
    en: 'Unsaved input is lost, so give false while someone is using the page.',
  });
  await wait(600);

  // まとめ
  await wide(
    `<div class="rows" id="rows">${row('okeru.config.ts', { ja: 'アイコン、オフライン、キャッシュなど', en: 'Icon, offline page, what to keep, …' })}</div>`,
    note({
      ja: 'every と reload は startPwa() に渡し、update() は startPwa() の戻り値から呼び出します',
      en: 'Give every and reload to startPwa(). It returns the object that has update()',
    }),
  );
  await film('show', 'wide', true);
  await say(
    {
      ja: 'ビルドの設定は okeru.config.ts に、|更新の設定は startPwa に書きます。',
      en: 'In short: the build is set in okeru.config.ts,| and updates in startPwa().',
    },
    () =>
      film(
        'add',
        'rows',
        [
          row('every', { ja: '更新を確認する間隔', en: 'How often to look for updates' }),
          row('update()', { ja: 'ボタンですぐに切り替える', en: 'Switch at once, from a button' }),
          row('reload', {
            ja: '操作がない間に、自動で切り替える',
            en: 'Switch by itself while nobody is there',
          }),
        ].join(''),
      ),
  );
}
