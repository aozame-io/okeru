/** どの確認ができたかを、この端末に覚えておく。okeru とは関係のない、このアプリだけのもの */
import { useSyncExternalStore } from 'hono/jsx/dom';

export const CHECKS = {
  install: 'ホーム画面から開く',
  offline: 'つながらなくても開く',
  update: '新しい版に変わる',
  share: '共有を受け取る',
  awake: '画面をつけたまま',
  inside: 'LINE などの中で気づく',
} as const;
export type Check = keyof typeof CHECKS;
type Results = Partial<Record<Check, string>>;

// GitHub Pages では、ほかのアプリと置き場所を分け合う。名前がぶつからないようにする
const KEY = 'okeru-check:results';
const read = (): Results => JSON.parse(localStorage.getItem(KEY) ?? '{}') as Results;

let results = read();
const listeners = new Set<() => void>();
function set(next: Results): void {
  results = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  for (const listener of listeners) listener();
}

export function passed(check: Check): void {
  if (results[check] === undefined) set({ ...results, [check]: new Date().toISOString() });
}
export const clearResults = (): void => set({});

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useResults = (): Results =>
  useSyncExternalStore(
    subscribe,
    () => results,
    () => results,
  );

/** 貼り付けて送れる形の結果 */
export const resultsAsText = (): string =>
  [
    'okeru 実機チェックの結果',
    ...Object.entries(CHECKS).map(
      ([check, name]) => `${results[check as Check] === undefined ? '－' : '○'} ${name}`,
    ),
    `版: ${__BUILT__}`,
    `端末: ${navigator.userAgent}`,
  ].join('\n');
