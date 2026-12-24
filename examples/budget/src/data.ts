/** 使ったお金と予算。この端末の中だけに置く */
export type Entry = { id: string; day: string; kind: string; yen: number };
export type Data = { budget: number; entries: Entry[] };

export const KINDS = ['食べもの', '日用品', '交通', '遊び', 'ほか'] as const;

const KEY = 'okeru-budget:data';

export const load = (): Data =>
  JSON.parse(localStorage.getItem(KEY) ?? '{"budget":50000,"entries":[]}') as Data;
export const save = (data: Data): void => localStorage.setItem(KEY, JSON.stringify(data));

export const yen = (value: number): string => `${value.toLocaleString('ja-JP')}円`;

export const asCsv = ({ entries }: Data): string =>
  ['日付,種類,金額', ...entries.map(({ day, kind, yen: value }) => `${day},${kind},${value}`)].join(
    '\r\n',
  );
