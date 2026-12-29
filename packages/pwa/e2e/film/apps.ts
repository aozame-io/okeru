/** 動画に出すメモのアプリ（examples/memo）を、okeru なし・1 つ目の版・新しい版の 3 つにビルドする */
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';

export type Locale = 'en' | 'ja';

export const EXAMPLES = join(import.meta.dir, '../../../../examples');

/** 英語の動画で置き換える、アプリの言葉 */
export const ENGLISH = {
  'src/App.svelte': [
    ['<h1>メモ</h1>', '<h1>Notes</h1>'],
    ['オフライン（書いても大丈夫）', 'Offline (you can still write)'],
    ['新しいバージョンがあるよ。', 'A new version is here.'],
    ['更新する', 'Update'],
    ['新しいメモ', 'New note'],
    ['書いてみてね', 'Write something'],
    ['残す', 'Save'],
    ['消す', 'Delete'],
    ['まだ何も無いよ。', 'Nothing here yet.'],
    ["'ja-JP'", "'en-US'"],
  ],
  'index.html': [
    ['lang="ja"', 'lang="en"'],
    ['<title>メモ</title>', '<title>Notes</title>'],
  ],
} as const;

/** 新しい版。どこが変わったか、ひと目で分かるように、色と見出しを変える */
export const NEWER = {
  'src/App.svelte': [['</h1>', ' <small>({notes.length})</small></h1>']],
  'src/style.css': [['--main: #8a5a00', '--main: #0f6b52']],
} as const;

/** サービスワーカーも manifest も無い、ふつうの Web アプリ */
const BARE = {
  'vite.config.ts': [['svelte(), okeru()', 'svelte()']],
  // 読み直すと開けなくなるので、「書いても大丈夫」とは出さない
  'src/App.svelte': [['{#if !$pwa.online}', '{#if false}']],
} as const;

export type Changes = Record<string, readonly (readonly [string, string])[]>;

export async function change(folder: string, changes: Changes): Promise<void> {
  await Promise.all(
    Object.entries(changes).map(async ([name, pairs]) => {
      const file = Bun.file(join(folder, name));
      const text = pairs.reduce(
        (before, [from, to]) => {
          if (!before.includes(from))
            throw new Error(`examples/memo の ${name} に「${from}」が無い`);
          return before.replaceAll(from, to);
        },
        await file.text(),
      );
      await file.write(text);
    }),
  );
}

export type Apps = {
  bare: string;
  first: string;
  newer: string;
  /** ビルドの最後に okeru が出した行 */
  report: string[];
  remove: () => Promise<void>;
};

/** examples/memo を、`wanted` の置き換えごとにビルドする。返すフォルダは dist */
export async function buildMemos<K extends string>(
  locale: Locale,
  wanted: Record<K, Changes[]>,
): Promise<{ apps: Record<K, { folder: string; said: string }>; remove: () => Promise<void> }> {
  // 依存へのリンクは、写すと元の場所を指すようになる
  const work = await mkdtemp(join(EXAMPLES, '.film-'));
  const make = async (name: string, changes: Changes[]) => {
    const folder = join(work, name);
    await cp(join(EXAMPLES, 'memo'), folder, {
      recursive: true,
      filter: (path) => !path.endsWith('/dist'),
    });
    await [...(locale === 'en' ? [ENGLISH] : []), ...changes].reduce(async (before, one) => {
      await before;
      await change(folder, one);
    }, Promise.resolve());
    const { stdout, stderr } = await Bun.$`bunx --bun vite build`.cwd(folder).quiet();
    return { folder: join(folder, 'dist'), said: `${stdout.toString()}\n${stderr.toString()}` };
  };
  const names = Object.keys(wanted) as K[];
  const built = await Promise.all(
    names.map(async (name) => [name, await make(name, wanted[name])] as const),
  );
  return {
    apps: Object.fromEntries(built) as Record<K, { folder: string; said: string }>,
    remove: () => rm(work, { recursive: true, force: true }),
  };
}

export async function buildApps(locale: Locale): Promise<Apps> {
  const { apps, remove } = await buildMemos(locale, { bare: [BARE], first: [], newer: [NEWER] });
  return {
    bare: apps.bare.folder,
    first: apps.first.folder,
    newer: apps.newer.folder,
    report: apps.first.said.split('\n').filter((line) => line.startsWith('okeru: ')),
    remove,
  };
}
