/** API のページ（関数ごとの型と説明）が、公開している関数と食い違わないこと。型は `mise run docs:api` で書き直す */
import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';

import { codeIn } from '../packages/pwa/e2e/guide';
import { API, FOLDERS, sectionsIn, typesOf } from '../scripts/apiTypes';

const ROOT = join(import.meta.dir, '..');
const ofPwa = Object.keys(await import('../packages/pwa/src/page'));
const ofWebview = Object.keys(await import('../packages/webview/src/inPage'));
/** 説明を書く関数。webview の入口は pwa の関数も公開しているが、説明は pwa のページにある */
const FUNCTIONS: Record<(typeof API)[number]['entry'], string[]> = {
  // startPwa() は、ページの最初で説明している
  'packages/pwa/src/page.ts': ofPwa.filter((name) => name !== 'startPwa'),
  'packages/webview/src/inPage.ts': ofWebview.filter((name) => !ofPwa.includes(name)),
};
const plain = (code: string): string => code.replaceAll(/[\s;,|]/gu, '');
/** 引数と、型の項目の名前。関数の型の中の引数（`(state) => void`）は、説明しなくてよい */
const namesIn = (code: string): string[] => [
  ...Array.from(code.matchAll(/^function \w+(?:<[^(]*>)?\(([\s\S]*?)\): /gmu), ([, given = '']) =>
    Array.from(
      given.replaceAll(/\([^()]*\)/gu, '').matchAll(/(?:^|,)\s*(\w+)\??:/gu),
      ([, name = '']) => name,
    ),
  ).flat(),
  ...Array.from(code.matchAll(/^ {2,}(?:readonly )?(\w+)\??:/gmu), ([, name = '']) => name),
];
const withoutCode = (text: string): string => text.replaceAll(/^```.*?^```$/gmsu, '');
/** 文と表の中の `名前`・`名前()`・`'値'` など */
const wordsIn = (text: string): string[] =>
  Array.from(
    withoutCode(text).matchAll(/`([^`\n]+)`/gu),
    ([, code = '']) => code.match(/\w+/gu) ?? [],
  )
    .flat()
    .map(String);

const guides = await Promise.all(
  API.map(async ({ entry, pages }) => {
    const types = await typesOf(entry);
    const read = FOLDERS.map(async (folder) => {
      const texts = pages.map((page) => Bun.file(join(ROOT, folder, page)).text());
      const all = await Promise.all(texts);
      return { title: `${folder}: ${entry}`, entry, types, pages: all.map(sectionsIn) };
    });
    return Promise.all(read);
  }),
);

guides.flat().forEach(({ title, entry, types, pages }) => {
  describe(title, () => {
    test('公開している関数が、どれも1回だけある', () => {
      const written = pages.flat().map(({ name }) => name);
      expect(written.toSorted()).toEqual(FUNCTIONS[entry].toSorted());
    });
    pages.forEach((sections) => {
      const known = new Set<string>();
      const there = new Set(sections.flatMap(({ code }) => code.match(/\w+/gu) ?? []).map(String));
      sections.forEach(({ name, code, text }) => {
        const wanted = types(name, known);

        test(`${name}(): 型が今の型と同じ（違うときは mise run docs:api）`, () => {
          expect(plain(code)).toBe(plain(wanted.code));
        });
        test(`${name}(): 引数と項目、必要な権限の説明と、使う例がある`, () => {
          const words = new Set(wordsIn(text));
          const wantedNames = namesIn(code).filter((one) => one !== 'options');
          expect(wantedNames.filter((one) => !words.has(one))).toEqual([]);
          const allow = Array.from(wanted.about.matchAll(/--allow [a-z-]+/gu), ([one]) => one);
          expect(allow.filter((one) => !text.includes(one))).toEqual([]);
          const examples = codeIn(text).filter(({ language }) => language === 'ts');
          expect(examples.some((example) => example.code.includes(`${name}(`))).toBeTrue();
        });
        test(`${name}(): 表に、型に無い名前や値が残っていない`, () => {
          const cells = Array.from(
            withoutCode(text).matchAll(/^\| (`[^|]*?) +\|/gmu),
            ([, cell = '']) => cell,
          );
          const said = cells.flatMap((cell) =>
            Array.from(cell.matchAll(/`'?([a-z]\w*)/gu), ([, one = '']) => one),
          );
          expect(said.filter((one) => !there.has(one))).toEqual([]);
        });
      });
    });
  });
});
