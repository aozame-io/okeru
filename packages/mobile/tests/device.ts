/**
 * 固めた @okeru/mobile を入れて小さなアプリを作り、本物の端末の代わり（シミュレーターかエミュレーター）で開く。
 *
 *   mise run test:mobile -- <iphone|ipad|android>
 *
 * iPhone と iPad は、Xcode のある Mac だけ。android は、エミュレーターを先に起動しておく。PICTURES に置き場所を書くと、画面の写しを残す。
 */
import { expect } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

/* oxlint-disable no-console -- 端末の試験の経過を、記録に残す */
const ID = 'io.example.okeru-sample';
const ANDROID_ID = 'io.example.okeru_sample';
const PORT = 4815;
const PACKAGE = join(import.meta.dir, '..');
const SAMPLE = join(import.meta.dir, 'sample');
const BUN = process.execPath;

const [device = ''] = process.argv.slice(2);
if (!['iphone', 'ipad', 'android'].includes(device))
  throw new Error('使い方: mise run test:mobile -- <iphone|ipad|android>');
const isAndroid = device === 'android';
const adb = join(
  process.env['ANDROID_HOME'] ?? join(homedir(), 'Android/Sdk'),
  'platform-tools/adb',
);

const folder = await mkdtemp(join(tmpdir(), 'okeru-mobile-'));
const pictures = process.env['PICTURES'] ?? join(folder, 'pictures');
await mkdir(pictures, { recursive: true });

// 画面から届いたもの。まだ聞いていない答えも、届いた順にためる
const heard = new Map<string, string[]>();
let next = '';
const server = Bun.serve({
  port: PORT,
  async fetch(request) {
    const name = new URL(request.url).pathname.slice(1);
    const headers = { 'access-control-allow-origin': '*' };
    if (name === 'next') {
      const what = next;
      next = '';
      return new Response(what, { headers });
    }
    heard.set(name, [...(heard.get(name) ?? []), await request.text()]);
    return new Response('', { headers });
  },
});

async function until<Value>(
  what: string,
  look: () => Promise<Value | undefined> | Value | undefined,
  seconds = 60,
): Promise<Value> {
  const end = Date.now() + seconds * 1000;
  // oxlint-disable-next-line no-restricted-syntax -- 間を空けて見に行き、見えたところで止める
  while (Date.now() < end) {
    // oxlint-disable-next-line no-await-in-loop -- 同上
    const found = await look();
    if (found !== undefined) return found;
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await Bun.sleep(300);
  }
  await picture('failed');
  if (isAndroid) {
    const shown = await screen();
    console.log(shown.map(([, text]) => text).filter(Boolean));
  }
  throw new Error(`${what} を待っても来ない: ${String(heard.get('at')?.at(-1))}`);
}
const said = (name: string, seconds?: number): Promise<string> =>
  until(
    name,
    () => {
      const [first, ...rest] = heard.get(name) ?? [];
      heard.set(name, rest);
      return first;
    },
    seconds,
  );

async function picture(name: string): Promise<void> {
  const file = join(pictures, `${device}-${name}.png`);
  await (isAndroid
    ? Bun.$`${adb} exec-out screencap -p > ${file}`.quiet()
    : Bun.$`xcrun simctl io booted screenshot ${file}`.quiet());
}

/** Android の画面にある言葉と、その場所 */
async function screen(): Promise<RegExpExecArray[]> {
  await Bun.$`${adb} shell uiautomator dump /sdcard/window.xml`.quiet().nothrow();
  const seen = await Bun.$`${adb} shell cat /sdcard/window.xml`.quiet().nothrow().text();
  return [...seen.matchAll(/ text="([^"]*)"[^>]* bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/gu)];
}

/** Android の画面にある言葉の真ん中を押す */
async function press(word: RegExp): Promise<void> {
  const [x, y] = await until(String(word), async () => {
    const shown = await screen();
    const node = shown.find(([, text = '']) => word.test(text)) ?? [];
    const [left = 0, top = 0, right = 0, bottom = 0] = node.slice(2).map(Number);
    return right === 0 ? undefined : [(left + right) >> 1, (top + bottom) >> 1];
  });
  await Bun.$`${adb} shell input tap ${x} ${y}`;
}

/** Android で、別のアプリの画面が前に出ていれば、それ */
async function outside(): Promise<string | undefined> {
  const shown = await Bun.$`${adb} shell dumpsys activity activities`.quiet().text();
  const top = /ResumedActivity[:=].*/u.exec(shown)?.[0] ?? '';
  return top === '' || top.includes(ANDROID_ID) ? undefined : top;
}

async function change(path: string, from: string, to: string): Promise<void> {
  const file = join(folder, 'mobile', path);
  const text = await Bun.file(file).text();
  expect(text).toContain(from);
  await Bun.write(file, text.replace(from, to));
}

try {
  const page = join(folder, 'page');
  const main = await Bun.build({ entrypoints: [join(SAMPLE, 'main.ts')], target: 'browser' });
  const [code] = main.outputs;
  if (code === undefined) throw new Error('サンプルが組み立てられない');
  const files: Record<string, string | Blob> = {
    'index.html': Bun.file(join(SAMPLE, 'index.html')),
    'icon.png': Bun.file(join(SAMPLE, 'icon.png')),
    'manifest.webmanifest': JSON.stringify({
      name: `The app's "sample" & more`,
      short_name: "あ's & <okeru>",
      background_color: '#0b3d2e',
      lang: 'ja',
      icons: [{ src: 'icon.png', sizes: '512x512', type: 'image/png' }],
    }),
    '_app/main.js': await code.text(),
    '_app/main.js.gz': 'packed',
    '_app/あ b.txt': 'a file',
    '.well-known/a.json': '{}',
    'in/index.html': 'inner',
    'about.html':
      '<!doctype html><html><head><script type="module" src="/_app/main.js"></script></head><body></body></html>',
    'numbers.txt': '0123456789',
  };
  await Promise.all(Object.entries(files).map(([name, text]) => Bun.write(join(page, name), text)));
  await Bun.write(join(folder, 'package.json'), '{ "private": true, "version": "1.2.3" }');
  await Bun.write(
    join(folder, 'okeru.config.ts'),
    `import { defineConfig } from '@okeru/mobile/config';
export default defineConfig({ mobile: { page: 'page', id: '${ID}', allow: { camera: 'To try it' } } });
`,
  );
  const file = join(folder, 'package.tgz');
  await Bun.$`${BUN} pm pack --cwd ${PACKAGE} --filename ${file} --quiet`.quiet();
  await Bun.$`${BUN} add ${file}`.cwd(folder).quiet();
  const cli = join(folder, 'node_modules/@okeru/mobile/dist/cli.js');
  await Bun.$`${BUN} ${cli}`.cwd(folder);
  // アプリは、暗号の無い http へは行けない。試験のサーバーとだけ話せるようにする
  if (isAndroid) {
    await change(
      'android/app/src/main/AndroidManifest.xml',
      '<application',
      '<application android:usesCleartextTraffic="true"',
    );
    await Bun.$`${adb} reverse tcp:${PORT} tcp:${PORT}`.quiet();
  } else {
    await change(
      'ios/App/Info.plist',
      '<plist version="1.0"><dict>',
      '<plist version="1.0"><dict><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>',
    );
  }

  const started = Date.now();
  await Bun.$`${BUN} ${cli} run ${device}`.cwd(folder);
  console.log(`組み立てて開くまで: ${String(Math.round((Date.now() - started) / 1000))} 秒`);
  if (isAndroid) await press(/^while using the app$/iu); // カメラを使ってよいか
  const first = JSON.parse(await said('results')) as Record<string, string>;
  console.log(first);
  await Bun.sleep(1000);
  await picture('page');
  const { times, dark, safe, camera, ...rest } = first;
  console.log({ times, dark, safe, camera });
  expect(rest).toEqual({
    address: isAndroid ? '"https://app.localhost"' : '"app://localhost"',
    system: isAndroid ? '"android"' : '"ios"',
    secure: 'true',
    script: 'true',
    standalone: 'true',
    file: '[200,"text/plain","a file"]',
    hidden: '[200,"application/json","{}"]',
    folder: isAndroid
      ? String.raw`[200,"text/html","<script src=\"/~okeru"]`
      : '[200,"text/html","inner"]',
    named: '[200,"text/html","<!doctype html><html"]',
    route: String.raw`[200,"text/html","<!doctype html>\n<htm"]`,
    missing: '404',
    packed: '404',
    outside: '404',
    part: '[206,"bytes 2-4/10","234"]',
    end: '[206,"bytes 7-9/10","789"]',
    share: '"function"',
    digest: '32',
    database: '"open"',
    awake: 'true',
    microphone: '"NotAllowedError"',
    besideOther: 'true',
    besideOwn: 'true',
    frame: isAndroid ? '["undefined","no way"]' : '["undefined","refused"]',
  });
  expect(times).toBe('1');
  if (isAndroid) expect(camera).toBe('"given"');

  // もう一度開くと、保存したものが残っている
  await Bun.$`${BUN} ${cli} run ${device}`.cwd(folder);
  expect(JSON.parse(await said('results'))).toMatchObject({ times: '2' });

  if (isAndroid) {
    next = 'confirm';
    await Bun.sleep(1500);
    await picture('confirm');
    await press(/^OK$/iu);
    expect(await said('answered')).toBe('true');

    next = 'save';
    await Bun.sleep(3000);
    await picture('save');
    await press(/^save$/iu);
    const note = await until('保存したファイル', async () => {
      const found = await Bun.$`${adb} shell cat /sdcard/Download/okeru-note.txt`.quiet().nothrow();
      // 名前が決まったところで空のファイルができ、そのあとに中身が入る
      return found.exitCode === 0 && found.stdout.length > 0 ? found.text() : undefined;
    });
    expect(note).toBe('saved by the page');

    // 人が押さずに移ったページは、Chrome と同じく、戻るときに飛ばされる
    await press(/^To the other page$/u);
    await said('results');
    next = 'here';
    expect(await said('here')).toBe('/about');
    await Bun.$`${adb} shell input keyevent BACK`;
    await Bun.sleep(1500);
    next = 'here';
    expect(await said('here')).toBe('/');
    // 最初のページで戻ると、アプリの外へ出る
    await Bun.$`${adb} shell input keyevent BACK`;
    await until('アプリの外', outside);
    await Bun.$`${BUN} ${cli} run ${device}`.cwd(folder);
    await said('results');

    await Bun.$`${adb} shell cmd uimode night yes`.quiet();
    await Bun.sleep(1000);
    next = 'dark';
    expect(await said('dark')).toBe('true');

    next = 'leave';
    await until('ブラウザー', outside);
    await picture('browser');

    // ストアに出す形
    await Bun.$`./gradlew --quiet :app:bundleRelease`.cwd(join(folder, 'mobile/android'));
    const bundle = Bun.file(
      join(folder, 'mobile/android/app/build/outputs/bundle/release/app-release.aab'),
    );
    console.log(`.aab: ${String(Math.round(bundle.size / 1024))} KB`);
  } else {
    await Bun.$`xcrun simctl ui booted appearance dark`.quiet();
    await Bun.sleep(1500);
    next = 'dark';
    expect(await said('dark')).toBe('true');
    next = 'save';
    await Bun.sleep(10_000);
    await picture('save');
    await Bun.$`${BUN} ${cli} run ${device}`.cwd(folder);
    await said('results');
    next = 'confirm';
    await Bun.sleep(2000);
    await picture('confirm');
    await Bun.$`${BUN} ${cli} run ${device}`.cwd(folder);
    await said('results');
    next = 'leave';
    await Bun.sleep(15_000);
    await picture('browser');

    // ストアに出す形。署名には Apple の登録が要るので、しない
    const archive = join(folder, 'App.xcarchive');
    await Bun.$`xcodebuild archive -quiet -project App.xcodeproj -scheme App -destination generic/platform=iOS -archivePath ${archive} CODE_SIGNING_ALLOWED=NO`.cwd(
      join(folder, 'mobile/ios'),
    );
    const app = join(archive, 'Products/Applications/App.app');
    console.log(await Bun.$`du -sk ${app}`.text());
    console.log(await Bun.$`plutil -p ${join(app, 'Info.plist')}`.text());
  }
  console.log(`${device} で動いた`);
} finally {
  await server.stop(true);
  await rm(folder, { recursive: true, force: true });
}
