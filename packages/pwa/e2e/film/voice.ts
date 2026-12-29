/**
 * 動画の字幕を読み上げる声（日本語だけ）。chibi-tts（Apache-2.0）で、このパソコンの中で音を作る。字幕は外に送らない。
 *
 * 声のモデル（約 10 MB）は、初めて使うときに Hugging Face から取り、node_modules/.cache に置く。声と作りは soroe の
 * 動画（soroe の scripts/demo/voice.ts）に合わせてある。
 */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { fetchModel, resolve } from 'chibi-runtime';
import { load } from 'chibi-runtime/tts';

import type { Sound } from './sound';

const CACHE = join(import.meta.dir, '../../../../node_modules/.cache/okeru-film-voice');
const MODELS = ['chibi-tts', 'chibi-yomi', 'chibi-yomi:words'];

/** そのままだと読み間違える言葉。`'` は声が下がる所 */
const READINGS = [
  ['okeru', "オケ'ル"],
  ['webview', "ウェブビュ'ー"],
  ['WebView', "ウェブビュ'ー"],
  ['Tauri', "タ'ウリ"],
  ['数行', "スーギョ'ー"],
  ['開い', 'ヒライ'],
  ['開く', 'ヒラク'],
  ['開き', 'ヒラキ'],
  // 「ナンデ（なぜ）」と読む
  ['何で作', "ナ'ニデツク"],
] as const;

/** 台本の `|` を読む時刻（音の頭からの秒）も返す */
export type Speech = { sound: Sound; cues: number[] };

export async function loadVoice(): Promise<(text: string) => Speech> {
  await Promise.all(
    MODELS.map(async (name) => {
      const { entry, file } = resolve(name);
      const kept = Bun.file(join(CACHE, entry.name, file.file));
      if (kept.size !== file.size) await Bun.write(kept, await fetchModel(name));
    }),
  );
  const speaker = await load('chibi-tts', { base: pathToFileURL(CACHE) });
  const symbolsOf = (text: string): string[] => {
    const read: unknown = JSON.parse(
      speaker.reader.read_layer1_with_words(text.normalize('NFKC'), READINGS),
    );
    const symbols: unknown = read instanceof Object ? Reflect.get(read, 'symbols') : undefined;
    return Array.isArray(symbols) ? symbols.map(String) : [];
  };
  return (text) => {
    // 数字の前後が空いていると「1 枚」を「イチ マイ」と読む
    const parts = text.replaceAll(/(?<=\d) | (?=\d)/gu, '').split('|');
    const words = parts.join('');
    const timings: { sentence: string; frames: number[] }[] = [];
    const { audio, sampleRate } = speaker.speak(words, {
      voice: 'mio',
      words: READINGS,
      durations(timing) {
        timings.push(timing);
        return timing.frames;
      },
    });
    if (process.env['READINGS'] !== undefined) console.warn(words, symbolsOf(words).join(' '));
    const cues = parts.slice(0, -1).map((_, index) => {
      const before = parts.slice(0, index + 1).join('').length;
      let from = 0;
      let frames = 0;
      // 印のある文までは文の長さを足し、その文の中は、印までの音の長さを足す
      timings.some((timing) => {
        const inside = before <= from + timing.sentence.length;
        // 後ろの 2 つの音は、文の終わりの印
        const count = inside
          ? Math.max(0, symbolsOf(words.slice(from, before)).length - 2)
          : timing.frames.length;
        frames += timing.frames.slice(0, count).reduce((sum, frame) => sum + frame, 0);
        from += timing.sentence.length;
        return inside;
      });
      return (frames * speaker.frameMs) / 1000;
    });
    return { sound: { samples: audio, rate: sampleRate }, cues };
  };
}
