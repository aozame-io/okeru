import { find, forget, put } from '@okeru/wasm/search';

/** `line` は 1 から、`column` は 0 から数える */
export type Hit = { path: string; line: number; column: number; length: number; text: string };
export type Question =
  | { put: number; path: string; bytes: Uint8Array<ArrayBuffer> }
  | { question: number; words: string; ignoresCase: boolean; most: number };
export type Answer = { question: number; hits: Hit[] };

const paths: string[] = [];
/** 頭のほうに 0 があれば、文字のファイルではない */
const isText = (bytes: Uint8Array): boolean => !bytes.subarray(0, 8000).includes(0);

function look(words: string, ignoresCase: boolean, most: number): Hit[] {
  if (words === '') return [];
  return find(words, ignoresCase, most).map((hit) => {
    const { file, line, column, text } = hit;
    hit.free();
    return { path: paths[file]!, line, column, length: words.length, text };
  });
}

addEventListener('message', ({ data }: MessageEvent<Question>) => {
  if ('put' in data) {
    if (!isText(data.bytes)) return forget(data.put);
    paths[data.put] = data.path;
    return put(data.put, data.bytes);
  }
  const { question, words, ignoresCase, most } = data;
  const answer: Answer = { question, hits: look(words, ignoresCase, most) };
  return postMessage(answer);
});
