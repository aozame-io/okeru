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
const play = async (): Promise<unknown> => {
  const sound = new Audio();
  sound.muted = true;
  const on = (name: string): Promise<unknown> => {
    const begun = performance.now();
    return new Promise((resolve) => {
      sound.addEventListener(name, () => resolve(Math.round(performance.now() - begun)), {
        once: true,
      });
      sound.addEventListener('error', () => resolve(`error ${String(sound.error?.message)}`));
      setTimeout(() => resolve('timeout'), 20_000);
    });
  };
  const pause = (): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, 3000);
    });
  const [known, can] = [on('loadedmetadata'), on('canplay')];
  sound.src = '/a.wav';
  const begun = [await known, await can];
  let played = 'plays';
  try {
    await sound.play();
  } catch (error) {
    played = String(error);
  }
  await pause();
  const at = sound.currentTime;
  const sought = on('seeked');
  sound.currentTime = 2000;
  const seek = await sought;
  await pause();
  return { begun, played, at, seek, after: sound.currentTime, long: sound.duration };
};
for (const cap of [0, 4 * MB, 16 * MB, 0, 4 * MB]) {
  try {
    await using opened = await open({ app, env: { OKERU_CAP: String(cap) } });
    const window = await opened.window();
    let peak = 0;
    const timer = setInterval(() => {
      const look = async (): Promise<void> => {
        peak = Math.max(peak, await memory());
      };
      if (!isWindows) void look();
    }, 150);
    const result = await window.evaluate(play);
    clearInterval(timer);
    console.log('RESULT', cap / MB, result, Math.round(isWindows ? await memory() : peak), 'MB');
  } catch (error) {
    console.log('FAILED', cap, String(error));
  }
}
