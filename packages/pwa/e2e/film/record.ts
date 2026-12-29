/** ページを撮って MP4（H.264）にする。Chrome が画面の変わるたびに送ってくるこまを、ffmpeg で並べる（soroe の動画と同じ作り） */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Page } from '@playwright/test';

import { mix, toWav, type Sound } from './sound';

export type Recording = {
  /** 今の所に音を入れる */
  play: (sound: Sound) => void;
  save: (file: string) => Promise<void>;
};

export async function startRecording(page: Page): Promise<Recording> {
  const frames: { data: string; at: number }[] = [];
  const sounds: { sound: Sound; at: number }[] = [];
  const session = await page.context().newCDPSession(page);
  session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ data, at: metadata.timestamp ?? 0 });
    void session.send('Page.screencastFrameAck', { sessionId });
  });
  await session.send('Page.startScreencast', { format: 'jpeg', quality: 92 });
  return {
    play(sound) {
      sounds.push({ sound, at: Date.now() / 1000 });
    },
    async save(file) {
      const ended = Date.now() / 1000;
      await session.send('Page.stopScreencast');
      const work = await mkdtemp(join(tmpdir(), 'okeru-film-'));
      const began = frames[0]?.at ?? 0;
      await Promise.all(
        frames.map(({ data }, index) =>
          Bun.write(join(work, `${String(index)}.jpg`), Buffer.from(data, 'base64')),
        ),
      );
      // こまは画面が変わったときだけ来る。次のこままでの長さを付けて並べる
      const list = frames.flatMap(({ at }, index) => [
        `file '${String(index)}.jpg'`,
        `duration ${((frames[index + 1]?.at ?? ended) - at).toFixed(4)}`,
      ]);
      // concat は、最後のこまの長さを読まない。同じこまをもう 1 度置く
      list.push(`file '${String(frames.length - 1)}.jpg'`);
      await Bun.write(join(work, 'frames.txt'), list.join('\n'));
      const track = join(work, 'sound.wav');
      if (sounds.length > 0) {
        await Bun.write(
          track,
          toWav(mix(sounds.map(({ sound, at }) => ({ sound, at: at - began })))),
        );
      }
      const audio = sounds.length > 0 ? ['-i', track, '-c:a', 'aac', '-b:a', '64k'] : ['-an'];
      await Bun.$`ffmpeg -y -loglevel error -f concat -safe 0 -i ${join(work, 'frames.txt')} ${audio} -vf fps=25,scale=1280:-2 -c:v libx264 -preset slow -crf 28 -pix_fmt yuv420p -movflags +faststart ${file}`;
      await rm(work, { recursive: true });
    },
  };
}
