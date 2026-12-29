/**
 * 本物のウィンドウを動かすデスクトップ（Linux だけ）。画面の無い X サーバー（Xvfb）を立て、マウスとキーを xdotool で動かす。
 * 画面は ffmpeg で撮り、続けて届く絵（multipart）として舞台（stage.html）に流す。
 */
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Locale } from './apps';

export const SIZE = { width: 960, height: 600 };
const OWN = join(import.meta.dir, 'desk');
/**
 * ウィンドウの中の文字（Noto Sans JP、SIL OFL 1.1）。ページ用に字の範囲で分けたフォントは、GTK が 1 つとして扱えず、メニューのある
 * アプリの窓が開かない。分けていない物を、初めて使うときに取り、node_modules/.cache に置く。
 */
const FONTS = {
  from: 'https://raw.githubusercontent.com/notofonts/noto-cjk/f8d157532fbfaeda587e826d4cd5b21a49186f7c/Sans/SubsetOTF/JP/',
  folder: join(import.meta.dir, '../../../../node_modules/.cache/okeru-film-fonts'),
  sha256: {
    'NotoSansJP-Regular.otf': 'dff723ba59d57d136764a04b9b2d03205544f7cd785a711442d6d2d085ac5073',
    'NotoSansJP-Bold.otf': '1b0edfb500b73a4fa8a4fcaae1bbbd403994e08e73e3e0da37e70d3853f42c5f',
  },
};
const PATIENCE = 20_000;

type Place = { x: number; y: number };

/** そのフォントだけを見せる fontconfig の設定を書く。機械に入っているフォントは使わせない */
async function writeFonts(work: string): Promise<string> {
  await Promise.all(
    Object.entries(FONTS.sha256).map(async ([name, sha256]) => {
      const file = Bun.file(join(FONTS.folder, name));
      if (await file.exists()) return;
      const answer = await fetch(FONTS.from + name);
      const bytes = await answer.bytes();
      if (new Bun.CryptoHasher('sha256').update(bytes).digest('hex') !== sha256)
        throw new Error(`${name} の中身が、前に確かめた物と違う`);
      await Bun.write(file, bytes);
    }),
  );
  const settings = join(work, 'fonts.conf');
  await Bun.write(
    settings,
    // どの名前で頼まれても、このフォントを渡す。無い名前のままだと、WebKitGTK が字を上にずらす
    `<?xml version="1.0"?><fontconfig><dir>${FONTS.folder}</dir><match><edit name="family" mode="assign" binding="same"><string>Noto Sans JP</string></edit></match><cachedir>${join(work, 'fonts')}</cachedir></fontconfig>`,
  );
  return settings;
}

/** `ask` が答えるまで待つ */
const until = async <T>(what: string, ask: () => Promise<T | undefined>): Promise<T> => {
  const end = Date.now() + PATIENCE;
  // oxlint-disable-next-line no-restricted-syntax -- いつ出るか分からないので、出るまで待つ
  while (Date.now() < end) {
    const found = await ask();
    if (found !== undefined) return found;
    await Bun.sleep(50);
  }
  throw new Error(`${what} が ${String(PATIENCE)} ミリ秒待っても来ない`);
};

/** `scale` は文字の大きさ。動画では、字が読めるように大きくする */
export async function openDesk(locale: Locale, { width, height } = SIZE, scale = 1.3) {
  const work = await mkdtemp(join(tmpdir(), 'okeru-film-desk-'));
  // 名前は、保存ダイアログに出る
  const home = join(work, 'home');
  const documents = join(home, 'Documents');
  await mkdir(documents, { recursive: true });
  await Promise.all(
    ['themerc', 'close.xbm'].map((name) =>
      cp(join(OWN, name), join(home, 'themes/Film/openbox-3', name)),
    ),
  );

  // 空いている番号は、X サーバーが選んで 1 つ目の出力に書く
  const server = Bun.spawn(['Xvfb', '-displayfd', '1', '-screen', '0', `${width}x${height}x24`], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const { value } = await server.stdout.getReader().read();
  const env = {
    ...process.env,
    DISPLAY: `:${new TextDecoder().decode(value).trim()}`,
    HOME: home,
    XDG_DATA_HOME: home,
    XDG_CONFIG_HOME: join(home, 'config'),
    LC_ALL: locale === 'ja' ? 'ja_JP.UTF-8' : 'C.UTF-8',
    TZ: 'Asia/Tokyo',
    FONTCONFIG_FILE: await writeFonts(work),
    GDK_DPI_SCALE: String(scale),
    XCURSOR_SIZE: '32',
    // 前の機械でためた描画のコードが合わず、落ちることがある
    MESA_SHADER_CACHE_DISABLE: 'true',
  };
  const started: Bun.Subprocess[] = [];
  const start = (...command: string[]): void => {
    started.push(
      Bun.spawn(command, { cwd: documents, env, stdio: ['ignore', 'ignore', 'ignore'] }),
    );
  };
  const run = (...command: string[]): Promise<string> =>
    Bun.$`${command}`.cwd(documents).env(env).text();
  start('openbox', '--config-file', join(OWN, 'openbox.xml'));
  await Bun.sleep(800);
  // 描けても 1 で終わる
  await Bun.$`display -size ${width}x${height} -window root ${'gradient:#ffb496-#9a3a05'}`
    .env(env)
    .nothrow()
    .quiet();

  const windowNow = async (title: string): Promise<string | undefined> => {
    const { stdout } = await Bun.$`xdotool search --onlyvisible --name ${`^${title}$`}`
      .env(env)
      .nothrow()
      .quiet();
    return stdout.toString().trim().split('\n').findLast(Boolean);
  };
  /** 題がこの窓が出るのを待つ */
  const windowOf = (title: string) => until(`「${title}」の窓`, () => windowNow(title));
  const gone = (title: string) =>
    until(`「${title}」の窓が閉じるの`, async () =>
      (await windowNow(title)) === undefined ? true : undefined,
    );

  let mouse: Place = { x: width - 60, y: height - 50 };
  await run('xdotool', 'mousemove', String(mouse.x), String(mouse.y));
  /** 人の手のように、少しずつ動かす */
  const move = async (to: Place): Promise<void> => {
    const from = mouse;
    const steps = Array.from({ length: 24 }, (_, at) => {
      const part = (at + 1) / 24;
      const eased = part * part * (3 - 2 * part);
      return ['mousemove', from.x + (to.x - from.x) * eased, from.y + (to.y - from.y) * eased];
    });
    mouse = to;
    await run(
      'xdotool',
      ...steps.flatMap(([name, x, y]) => [
        String(name),
        String(Math.round(Number(x))),
        String(Math.round(Number(y))),
        'sleep',
        '0.016',
      ]),
    );
  };
  const camera = Bun.spawn(
    // prettier-ignore
    [
      'ffmpeg', '-loglevel', 'error', '-f', 'x11grab', '-framerate', '20', '-draw_mouse', '1',
      '-video_size', `${width}x${height}`, '-i', env.DISPLAY, '-c:v', 'mjpeg', '-q:v', '2',
      '-f', 'mpjpeg', '-boundary_tag', 'frame', 'pipe:1',
    ],
    { env, stdio: ['ignore', 'pipe', 'inherit'] },
  );

  return {
    documents,
    start,
    windowOf,
    gone,
    move,
    /** 今の画面を流し続ける。受け取れるのは 1 か所だけ */
    live: () =>
      new Response(camera.stdout, {
        headers: { 'content-type': 'multipart/x-mixed-replace;boundary=frame' },
      }),
    click: () => run('xdotool', 'click', '1'),
    key: (keys: string) => run('xdotool', 'key', keys),
    /** デスクトップの絵を PNG に書く */
    picture: (file: string) => run('import', '-window', 'root', file),
    /** 窓の枠の左上を `at` に置く */
    place: (window: string, at: Place, size: typeof SIZE) =>
      // prettier-ignore
      run('xdotool', 'windowsize', '--sync', window, String(size.width), String(size.height), 'windowmove', window, String(at.x), String(at.y)),
    /** 窓の場所。枠の分がずれるので、前に聞いた場所と比べるのに使う */
    where: async (window: string): Promise<Place> => {
      const said = await run('xdotool', 'getwindowgeometry', '--shell', window);
      const read = (name: string) => Number(new RegExp(`^${name}=(-?\\d+)$`, 'mu').exec(said)?.[1]);
      return { x: read('X'), y: read('Y') };
    },
    /** 日本語の字は、打つたびにキーへ割り当て直す。すぐに次へ移るか終わると、字が落ちる */
    type: (text: string) =>
      run(
        'xdotool',
        ...Array.from(new Intl.Segmenter().segment(text), ({ segment }) => [
          'type',
          '--args',
          '1',
          segment,
          'sleep',
          '0.12',
        ]).flat(),
      ),
    async close() {
      const all = [camera, ...started, server];
      all.forEach((one) => one.kill());
      await Promise.all(all.map((one) => one.exited));
      await rm(work, { recursive: true, force: true });
    },
  };
}
