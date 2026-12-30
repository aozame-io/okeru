/**
 * 閉じても、画面が落ちても残すもの: 開いていたタブと、書きかけの中身。フォルダーの場所ごとに localStorage に置く。
 * 切り離したウィンドウの並びは、そのウィンドウの中（sessionStorage）だけに置き、元のウィンドウの並びを上書きしない。
 */
import type { Group } from './desk';

/** タブを切り離してできたウィンドウ。アドレスで見分ける */
export const PART = '#part';
export const isPart = location.hash === PART;
const layouts = isPart ? sessionStorage : localStorage;
/** 切り離したウィンドウが、読み直したあとに開くフォルダー */
export const keptPlace = (): string | undefined =>
  isPart ? (sessionStorage.getItem('place') ?? undefined) : undefined;
export const keepPlace = (place: string): void => {
  if (isPart) sessionStorage.setItem('place', place);
};

export type Layout = { groups: readonly Group[]; focused: number; expanded: readonly string[] };
/** `writtenAt` は、書き始めたときのファイルの時刻。ほかのアプリの変更に気づくために使う */
export type Draft = { text: string; writtenAt: number };

const layoutOf = (place: string): string => `layout\n${place}`;
const draftsOf = (place: string): string => `draft\n${place}\n`;
const isTexts = (what: unknown): what is string[] =>
  Array.isArray(what) && what.every((one) => typeof one === 'string');
function read(key: string, from = localStorage): Record<string, unknown> {
  try {
    const what: unknown = JSON.parse(from.getItem(key) ?? '{}');
    return typeof what === 'object' && what !== null ? { ...what } : {};
  } catch {
    return {};
  }
}

/** 置ききれなかったら false */
function keep(key: string, what: Layout | Draft, to = localStorage): boolean {
  try {
    to.setItem(key, JSON.stringify(what));
    return true;
  } catch {
    // 前の書きかけを、今のものだと思わせない
    to.removeItem(key);
    return false;
  }
}
export const keepLayout = (place: string, what: Layout): boolean =>
  keep(layoutOf(place), what, layouts);
export const keepDraft = (place: string, path: string, what: Draft): boolean =>
  keep(`${draftsOf(place)}${path}`, what);
export const dropDraft = (place: string, path: string): void =>
  localStorage.removeItem(`${draftsOf(place)}${path}`);

export function keptLayout(place: string): Layout | undefined {
  const { groups, focused, expanded } = read(layoutOf(place), layouts);
  if (!Array.isArray(groups) || typeof focused !== 'number' || !isTexts(expanded)) return undefined;
  const all = groups.filter(
    (one: Partial<Group> | null): one is Group => typeof one?.id === 'number' && isTexts(one.tabs),
  );
  return { groups: all, focused, expanded };
}
export function keptDrafts(place: string): Map<string, Draft> {
  const start = draftsOf(place);
  const keys = Object.keys(localStorage).filter((key) => key.startsWith(start));
  return new Map(
    keys.flatMap((key) => {
      const { text, writtenAt } = read(key);
      const isWhole = typeof text === 'string' && typeof writtenAt === 'number';
      return isWhole ? [[key.slice(start.length), { text, writtenAt }]] : [];
    }),
  );
}
