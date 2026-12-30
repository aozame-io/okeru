/** 調べ用: 600 MB の音のファイルを、一度に渡す大きさを変えて再生し、待ち時間とメモリーを見る。 */
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { open as Open } from '../src/test';

/* oxlint-disable no-console, no-await-in-loop, no-restricted-syntax -- 結果を記録に残し、1 つずつ順に試す */
const OWN = join(import.meta.dir, '..');
const MB = 1024 * 1024;
const folder = await mkdtemp(join(tmpdir(), 'media-'));
const page = join(folder, 'page');
await mkdir(page);

const COUNT = 600;
const size = COUNT * MB;
const head = Buffer.alloc(44);
head.write('RIFF', 0);
head.writeUInt32LE(size + 36, 4);
head.write('WAVEfmt ', 8);
head.writeUInt32LE(16, 16);
head.writeUInt16LE(1, 20);
head.writeUInt16LE(2, 22);
head.writeUInt32LE(44_100, 24);
head.writeUInt32LE(176_400, 28);
head.writeUInt16LE(4, 32);
head.writeUInt16LE(16, 34);
head.write('data', 36);
head.writeUInt32LE(size, 40);
const piece = new Uint8Array(MB).map((_, at) => (at * 31) % 16);
await Bun.write(
  join(page, 'a.wav'),
  new Blob([head, ...Array.from({ length: COUNT }, () => piece)]),
);
await Bun.write(join(page, 'index.html'), '<!doctype html><title>M</title><h1>M</h1>');
await Bun.write(join(page, 'icon.png'), Bun.file(join(OWN, 'tests/sample/icon.png')));
await Bun.write(
  join(page, 'manifest.webmanifest'),
  '{"name":"M","icons":[{"src":"icon.png","sizes":"512x512"}]}',
);
await Bun.write(join(folder, 'package.json'), '{"private":true,"version":"1.0.0"}');
const cli = join(OWN, 'dist/cli.js');
const said = await Bun.$`${process.execPath} ${cli} page --id io.example.media --out app`
  .cwd(folder)
  .text();
console.log(said);
const line = said.split('\n').find((one) => one.includes(' is ready')) ?? '';
const app = join(folder, line.split(' is ready')[0] ?? '');
const { open } = (await import(join(OWN, 'dist/test.js'))) as { open: typeof Open };

const isWindows = process.platform === 'win32';
/** The most that the program of the window had, in MB. */
async function memory(): Promise<number> {
  if (isWindows) {
    const command =
      "(Get-Process | Where-Object { $_.Path -like '*okeru-test*' } | Measure-Object PeakWorkingSet64 -Maximum).Maximum";
    return Number(await Bun.$`powershell -NoProfile -Command ${command}`.quiet().text()) / MB;
  }
  const all = await Bun.$`ps -axo rss,command`.quiet().text();
  const own = all.split('\n').filter((one) => one.includes('okeru-test') && !one.includes('ps -'));
  return Math.max(0, ...own.map((one) => Number.parseInt(one, 10))) / 1024;
}
if (isWindows) {
  const maker = join(folder, 'ffmpeg.exe');
  const from =
    'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-win32-x64';
  await Bun.write(maker, await fetch(from));
  // 1 秒に約 3 MB、20 秒。場所の表は、ふつうに作ったとおり最後に置く
  await Bun.$`${maker} -loglevel error -f lavfi -i testsrc2=size=1280x720:rate=30:duration=20,noise=alls=40:allf=t -c:v libx264 -preset ultrafast -pix_fmt yuv420p -b:v 24M -maxrate 24M -bufsize 24M ${join(page, 'v.mp4')}`;
  console.log('video', Bun.file(join(page, 'v.mp4')).size / MB);
  await Bun.$`${process.execPath} ${cli} page --id io.example.media --out app`.cwd(folder).quiet();
}
const play = async (what: string, rate: number, seconds: number): Promise<unknown> => {
  const film = document.createElement('video');
  film.muted = true;
  document.body.replaceChildren(film);
  const names = ['waiting', 'stalled', 'error', 'seeked', 'canplay'];
  const seen: string[] = [];
  const begun = performance.now();
  const now = (): number => Math.round(performance.now() - begun);
  names.forEach((name) => {
    film.addEventListener(name, () => {
      seen.push(`${name}@${String(now())}`);
    });
  });
  const pause = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  film.src = what;
  film.playbackRate = rate;
  film.defaultPlaybackRate = rate;
  try {
    await film.play();
  } catch (error) {
    seen.push(String(error));
  }
  const plays = now();
  await pause(seconds * 1000);
  const at = film.currentTime;
  const quality = film.getVideoPlaybackQuality();
  film.currentTime = film.duration * 0.6;
  await pause(3000);
  const after = film.currentTime - film.duration * 0.6;
  const error = film.error?.message;
  return {
    plays,
    at,
    after,
    seen,
    dropped: quality.droppedVideoFrames,
    frames: quality.totalVideoFrames,
    long: film.duration,
    error,
  };
};
const tries = [
  ['/v.mp4', 1, 10],
  ['/v.mp4', 2, 8],
  ['/a.wav', 16, 15],
] as const;
for (const cap of [1024 * MB, 4 * MB, 1024 * MB, 4 * MB, MB]) {
  for (const [what, rate, seconds] of tries) {
    try {
      await using opened = await open({ app, env: { OKERU_CAP: String(cap) } });
      const window = await opened.window();
      const result = await window.evaluate(play, what, rate, seconds);
      const most = Math.round(await memory());
      console.log('RESULT', cap / MB, what, rate, JSON.stringify(result), most, 'MB');
    } catch (error) {
      console.log('FAILED', cap, what, String(error));
    }
  }
}
