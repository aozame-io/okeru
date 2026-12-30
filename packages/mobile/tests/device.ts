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

import { isLargeGiven, isLargeSaved, mostMemory } from './large';
import { heard, page, PORT, server } from './server';
import { TEXTS } from './texts';

/* oxlint-disable no-console -- 端末の試験の経過を、記録に残す */
const ID = 'io.example.okeru-sample';
const ANDROID_ID = 'io.example.okeru_sample';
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

async function until<Value>(
  what: string,
  look: () => Promise<Value | undefined> | Value | undefined,
  // 遅い機械では、アプリを開いてから画面の答えが届くまで 30 秒を超える
  seconds = 180,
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

/** 端末を暗い色にしたことが、画面に届くまで聞く。遅い機械では、数秒かかる */
const isDark = (): Promise<true> =>
  until('暗い色', async () => {
    page.next = 'dark';
    return (await said('dark')) === 'true' ? true : undefined;
  });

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
  const web = join(folder, 'page');
  const main = await Bun.build({ entrypoints: [join(SAMPLE, 'main.ts')], target: 'browser' });
  const [code] = main.outputs;
  if (code === undefined) throw new Error('サンプルが組み立てられない');
  const files: Record<string, string | Blob> = {
    'index.html': Bun.file(join(SAMPLE, 'index.html')),
    'icon.png': Bun.file(join(SAMPLE, 'icon.png')),
    '_app/main.js': await code.text(),
    ...TEXTS,
  };
  await Promise.all(Object.entries(files).map(([name, text]) => Bun.write(join(web, name), text)));
  await Bun.write(join(folder, 'package.json'), '{ "private": true, "version": "1.2.3" }');
  await Bun.write(
    join(folder, 'okeru.config.ts'),
    `import { defineConfig } from '@okeru/mobile/config';
export default defineConfig({ mobile: { page: 'page', id: '${ID}', allow: { camera: { en: 'To try it', ja: '試すため' } } } });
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
  const reopen = async (): Promise<string> => {
    await Bun.$`${BUN} ${cli} run ${device}`.cwd(folder);
    return said('results');
  };
  expect(JSON.parse(await reopen())).toMatchObject({ times: '2' });

  if (isAndroid) {
    page.next = 'confirm';
    await Bun.sleep(1500);
    await picture('confirm');
    await press(/^OK$/iu);
    expect(await said('answered')).toBe('true');

    page.next = 'save';
    await Bun.sleep(3000);
    await picture('save');
    await press(/^save$/iu);
    const note = await until('保存したファイル', async () => {
      const found = await Bun.$`${adb} shell cat /sdcard/Download/okeru-note.txt`.quiet().nothrow();
      // 名前が決まったところで空のファイルができ、そのあとに中身が入る
      return found.exitCode === 0 && found.stdout.length > 0 ? found.text() : undefined;
    });
    expect(note).toBe('saved by the page');

    // 動画くらいの大きさでも、アプリが落ちず、中身がそろう
    const begun = Date.now();
    page.next = 'large';
    await press(/^save$/iu);
    await until('保存した大きいファイル', () => isLargeSaved(adb));
    console.log(`大きいファイルの保存: ${String(Date.now() - begun)} ms`);
    console.log(`アプリのメモリーの最大: ${await mostMemory(adb, ANDROID_ID)}`);

    // 別のサイトの枠が出すファイルは、人が触ったあとだけ、ブラウザーで開く
    await Bun.sleep(6000);
    page.next = 'file';
    await Bun.sleep(4000);
    expect(await outside()).toBeUndefined();
    await press(/^secure: /u);
    page.next = 'file';
    await until('ファイルを開くブラウザー', outside);
    await reopen();

    // 人が押さずに移ったページは、Chrome と同じく、戻るときに飛ばされる
    await press(/^To the other page$/u);
    await said('results');
    page.next = 'here';
    expect(await said('here')).toBe('/about');
    await Bun.$`${adb} shell input keyevent BACK`;
    await Bun.sleep(1500);
    page.next = 'here';
    expect(await said('here')).toBe('/');
    // 最初のページで戻ると、アプリの外へ出る
    await Bun.$`${adb} shell input keyevent BACK`;
    await until('アプリの外', outside);
    await reopen();

    await Bun.$`${adb} shell cmd uimode night yes`.quiet();
    await isDark();

    page.next = 'leave';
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
    await isDark();
    page.next = 'large';
    await until('渡し終わった大きいファイル', () => isLargeGiven(ID));
    await Bun.sleep(5000);
    await picture('save');
    await reopen();
    page.next = 'confirm';
    await Bun.sleep(2000);
    await picture('confirm');
    await reopen();
    page.next = 'leave';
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
