import wasm from './search.wasm?url';

/** `line` は 1 から、`column` は 0 から数える */
export type Hit = { path: string; line: number; column: number; length: number; text: string };
export type Question =
  | { put: number; path: string; bytes: Uint8Array<ArrayBuffer> }
  | { question: number; words: string; ignoresCase: boolean; most: number };
export type Answer = { question: number; hits: Hit[] };

type Parts = {
  memory: WebAssembly.Memory;
  put: (file: number, length: number) => number;
  forget: (file: number) => void;
  words: (length: number) => number;
  find: (ignoresCase: boolean, most: number) => number;
  found: () => number;
  text: (file: number) => number;
};
const ready = WebAssembly.instantiateStreaming(fetch(wasm)).then(
  ({ instance }) => instance.exports as Parts,
);
const paths: string[] = [];
const encoder = new TextEncoder();
const decoder = new TextDecoder();
/** 行が長すぎるときに見せる長さ（バイト） */
const LINE = 400;
/** 頭のほうに 0 があれば、文字のファイルではない */
const isText = (bytes: Uint8Array): boolean => !bytes.subarray(0, 8000).includes(0);

function find(parts: Parts, words: string, ignoresCase: boolean, most: number): Hit[] {
  const written = encoder.encode(words);
  // メモリーは伸びると作り直されるので、場所をもらってから見る
  const at = parts.words(written.length);
  new Uint8Array(parts.memory.buffer).set(written, at);
  const count = parts.find(ignoresCase, most);
  const { buffer } = parts.memory;
  const found = new Uint32Array(buffer, parts.found(), count * 5);
  return Array.from({ length: count }, (_, which) => {
    const [file = 0, line = 0, column = 0, from = 0, to = 0] = found.subarray(which * 5);
    const text = new Uint8Array(buffer, parts.text(file) + from, Math.min(to - from, LINE));
    return { path: paths[file]!, line, column, length: words.length, text: decoder.decode(text) };
  });
}

// 順番どおりに答える
let before: Promise<unknown> = ready;
addEventListener('message', ({ data }: MessageEvent<Question>) => {
  before = before.then(async () => {
    const parts = await ready;
    if ('put' in data) {
      if (!isText(data.bytes)) return parts.forget(data.put);
      paths[data.put] = data.path;
      const at = parts.put(data.put, data.bytes.length);
      return new Uint8Array(parts.memory.buffer).set(data.bytes, at);
    }
    const hits = data.words === '' ? [] : find(parts, data.words, data.ignoresCase, data.most);
    const answer: Answer = { question: data.question, hits };
    return postMessage(answer);
  });
});
