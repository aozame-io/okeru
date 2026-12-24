/** メモはこの端末の中だけに置く。サーバーが無いので、つながっているかどうかは関係ない */
export type Note = { id: string; text: string; at: number };

const KEY = 'okeru-memo:notes';

export const load = (): Note[] => JSON.parse(localStorage.getItem(KEY) ?? '[]') as Note[];
export const save = (notes: readonly Note[]): void =>
  localStorage.setItem(KEY, JSON.stringify(notes));
