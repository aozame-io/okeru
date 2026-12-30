/** The module that is made of what a helper says of itself. In a real window it is tried by rust.ts. */
import { expect, test } from 'bun:test';

import { moduleFrom } from '../src/helperTypes';

const NOTHING = { functions: [], asked: [], types: [], wrong: [], rust: [] };
const one = (name: string): object => ({ name, docs: '', takes: [], gives: 'null' });
const made = (told: object): { js: string; dts: string } =>
  moduleFrom(JSON.stringify({ ...NOTHING, ...told }));

test('each function has its types, and what is written of it', () => {
  const { js, dts } = made({
    functions: [
      {
        name: 'resize',
        docs: 'Smaller. */',
        takes: [
          ['image', 'Uint8Array'],
          ['in', 'number'],
        ],
        gives: 'Size',
      },
    ],
    asked: [
      { name: 'confirm', docs: '', takes: [['text', 'string']], gives: 'null' },
      { ...one('pick'), gives: 'number' },
      { ...one('play'), takes: [['sound', 'ReadableStream<Uint8Array>']] },
      { ...one('clip'), takes: [['all', 'Array<Clip>']] },
    ],
    types: [
      'export type Size = number;',
      'export type Clip = { next: Clip | null, sound: Sound, };',
      'export type Sound = { of: ReadableStream<Uint8Array>, };',
    ],
  });
  expect(js).toContain(
    "export const resize = (v0, v1, options) => $call('resize', [v0, v1], options);",
  );
  expect(js).toContain("export const onConfirm = (handler) => $on('confirm', handler, true);");
  // Only one can answer, and a stream can be read once
  expect(js).toContain("$on('pick', handler, false);");
  expect(js).toContain("$on('play', handler, false);");
  expect(js).toContain("$on('clip', handler, false);");
  expect(dts).toContain(' * Smaller. *\\/\n */\n');
  // `in` is a word of TypeScript
  expect(dts).toContain(
    'function resize(image: Uint8Array, in_: number, options?: $CallOptions): Promise<Size>;',
  );
  expect(dts).toContain(
    'function onConfirm(handler: (text: string) => void | Promise<void>): () => void;',
  );
  expect(dts).toContain('export type Size = number;');
});

test('what the page cannot call is told of', () => {
  expect(() => moduleFrom('hello')).toThrow('calls only `okeru::run()`');
  expect(() => made({ functions: [one('delete')] })).toThrow('that is called delete');
  expect(() => made({ functions: [one('onA')], asked: [one('a')] })).toThrow('two functions onA');
  expect(() => made({ functions: [one('1x')] })).toThrow('that is called 1x');
  expect(() => made({ types: ['export type Promise = 1;'] })).toThrow('has a Promise already');
  expect(() => made({ wrong: ['no such type'] })).toThrow('no such type');
});
