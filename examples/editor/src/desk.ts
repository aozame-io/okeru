/** 何を開いていて、どう並べているか。画面は、ここを見て描く */
import { Document } from './documents';
import { chooseFolder, type Entry, type Folder, onLaunched } from './folder';
import { Search } from './search/search';

/** エディターの 1 つの欄。分けると 2 つになる */
export type Group = { id: number; tabs: readonly string[]; shown: string | undefined };
export type Place = { path: string; line: number; column: number; length: number };
export type Desk = {
  folder: Folder | undefined;
  /** 中を見たフォルダー。`''` が一番上 */
  listed: ReadonlyMap<string, readonly Entry[]>;
  expanded: readonly string[];
  files: readonly Extract<Entry, { kind: 'file' }>[];
  /** 検索に読ませた数 */
  read: number;
  open: ReadonlyMap<string, Document>;
  unsaved: ReadonlySet<string>;
  groups: readonly Group[];
  focused: number;
  /** 開いたら、ここへ行く */
  goTo: Place | undefined;
  problem: string | undefined;
};

const EMPTY: Desk = {
  folder: undefined,
  listed: new Map(),
  expanded: [],
  files: [],
  read: 0,
  open: new Map(),
  unsaved: new Set(),
  groups: [{ id: 0, tabs: [], shown: undefined }],
  focused: 0,
  goTo: undefined,
  problem: undefined,
};

let desk = EMPTY;
let search: Search | undefined;
const listeners = new Set<() => void>();
export const get = (): Desk => desk;
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function change(what: Partial<Desk>): void {
  desk = { ...desk, ...what };
  listeners.forEach((listener) => listener());
}
const changeGroup = (id: number, to: (group: Group) => Group): void =>
  change({ groups: desk.groups.map((one) => (one.id === id ? to(one) : one)) });

/** 失敗したら、その理由を見せる */
async function trying(what: string, task: () => Promise<void>): Promise<void> {
  try {
    await task();
  } catch (error) {
    change({ problem: `${what}: ${error instanceof Error ? error.message : String(error)}` });
  }
}
export const forgetProblem = (): void => change({ problem: undefined });

const isFine = (): boolean =>
  desk.unsaved.size === 0 ||
  confirm(`${desk.unsaved.size} つのファイルが未保存です。保存しないで閉じますか？`);

const show = (from: () => Promise<Folder | undefined>): Promise<void> =>
  trying('フォルダーを開けませんでした', async () => {
    const folder = await from();
    if (folder === undefined || !isFine()) return;
    search?.end();
    const own = new Search();
    search = own;
    change({ ...EMPTY, folder, listed: new Map([['', await folder.list('')]]) });
    const files = await folder.files();
    if (search !== own) return;
    change({ files });
    await own.read(files, (read) => {
      if (search === own) change({ read });
    });
  });

export const openFolder = (): Promise<void> => show(chooseFolder);
onLaunched((folder) => void show(() => Promise.resolve(folder)));

export const expand = (expanded: string[], path: string): Promise<void> =>
  trying('フォルダーの中を見られませんでした', async () => {
    change({ expanded });
    const { folder } = desk;
    if (folder === undefined || !expanded.includes(path) || desk.listed.has(path)) return;
    const inside = await folder.list(path);
    change({ listed: new Map([...desk.listed, [path, inside]]) });
  });

async function document(path: string, handle?: FileSystemFileHandle): Promise<void> {
  if (desk.open.has(path)) return;
  const found =
    handle ??
    desk.files.find((one) => one.path === path)?.handle ??
    [...desk.listed.values()].flat().find((one) => one.path === path)?.handle;
  if (found?.kind !== 'file') throw new Error(`${path} が見つかりません`);
  const opened = await Document.open(path, found as FileSystemFileHandle);
  let later: ReturnType<typeof setTimeout> | undefined;
  opened.onChange = () => {
    if (opened.isSaved === desk.unsaved.has(path)) {
      const others = [...desk.unsaved].filter((one) => one !== path);
      change({ unsaved: new Set(opened.isSaved ? others : [...others, path]) });
    }
    // 書きかけの中身も、検索に出るように
    clearTimeout(later);
    later = setTimeout(() => search?.put(path, new TextEncoder().encode(opened.text)), 300);
  };
  change({ open: new Map([...desk.open, [path, opened]]) });
}
export const openFile = (
  path: string,
  at?: Omit<Place, 'path'>,
  group = desk.focused,
): Promise<void> =>
  trying(`${path} を開けませんでした`, async () => {
    await document(path);
    changeGroup(group, (one) => ({
      ...one,
      tabs: one.tabs.includes(path) ? one.tabs : [...one.tabs, path],
      shown: path,
    }));
    change({ focused: group, goTo: at && { path, ...at } });
  });
export const arrived = (): void => {
  if (desk.goTo !== undefined) change({ goTo: undefined });
};
export const focus = (group: number): void => {
  if (desk.focused !== group) change({ focused: group });
};
export const shown = (): Document | undefined => {
  const group = desk.groups.find(({ id }) => id === desk.focused);
  return group?.shown === undefined ? undefined : desk.open.get(group.shown);
};

export function closeTab(group: number, path: string): void {
  const isElsewhere = desk.groups.some(({ id, tabs }) => id !== group && tabs.includes(path));
  const isLost = !isElsewhere && desk.unsaved.has(path);
  if (isLost && !confirm(`「${path}」は未保存です。保存しないで閉じますか？`)) return;
  changeGroup(group, (one) => {
    const at = one.tabs.indexOf(path);
    const tabs = one.tabs.filter((tab) => tab !== path);
    return { ...one, tabs, shown: one.shown === path ? (tabs[at] ?? tabs[at - 1]) : one.shown };
  });
  // 空になった欄は片付ける。最後の 1 つは残す
  const left = desk.groups.filter(({ tabs }) => tabs.length > 0);
  const groups = left.length === 0 ? desk.groups.slice(0, 1) : left;
  const focused = groups.some(({ id }) => id === desk.focused) ? desk.focused : groups[0]!.id;
  change({ groups, focused });
  if (isElsewhere) return;
  // 書きかけを捨てたので、検索もファイルの中身に戻す
  if (isLost) {
    void desk.open
      .get(path)
      ?.handle.getFile()
      .then(async (file) => search?.put(path, new Uint8Array(await file.arrayBuffer())));
  }
  change({
    open: new Map([...desk.open].filter(([one]) => one !== path)),
    unsaved: new Set([...desk.unsaved].filter((one) => one !== path)),
  });
}
/** 見ているファイルを、隣にも出す。もう分かれていれば、隣で開く */
export function split(): void {
  const own = desk.groups.find(({ id }) => id === desk.focused);
  if (own?.shown === undefined) return;
  const beside = desk.groups.find(({ id }) => id !== own.id);
  if (beside !== undefined) return void openFile(own.shown, undefined, beside.id);
  const id = own.id + 1;
  change({ groups: [...desk.groups, { id, tabs: [own.shown], shown: own.shown }], focused: id });
}
export const save = (): Promise<void> =>
  trying('保存できませんでした', async () => {
    const document = shown();
    if (document === undefined) return;
    const isTheirs = await document.hasChangedOutside();
    if (
      isTheirs &&
      !confirm(`「${document.name}」は、ほかのアプリでも変わりました。上書きしますか？`)
    )
      return;
    await document.save();
  });
export const saveAll = (): Promise<void> =>
  trying('保存できませんでした', async () => {
    const all = [...desk.unsaved].map((path) => desk.open.get(path)!);
    const theirs = await Promise.all(all.map((one) => one.hasChangedOutside()));
    await Promise.all(all.filter((_, at) => !theirs[at]).map((one) => one.save()));
    const left = all.filter((_, at) => theirs[at]).map(({ name }) => name);
    if (left.length > 0)
      throw new Error(
        `${left.join('、')} は、ほかのアプリでも変わったので、1 つずつ保存してください`,
      );
  });
export const createFile = (path: string): Promise<void> =>
  trying(`${path} を作れませんでした`, async () => {
    const { folder } = desk;
    if (folder === undefined) return;
    if (desk.files.some((one) => one.path === path)) return openFile(path);
    await folder.create(path);
    const parents = path.split('/').slice(0, -1);
    const ways = ['', ...parents.map((_, at) => parents.slice(0, at + 1).join('/'))];
    const listed = await Promise.all(
      ways.map(async (way) => [way, await folder.list(way)] as const),
    );
    change({
      listed: new Map([...desk.listed, ...listed]),
      expanded: [...new Set([...desk.expanded, ...ways.slice(1)])],
      files: await folder.files(),
    });
    await openFile(path);
  });
export const find = async (
  words: string,
  ignoresCase: boolean,
): Promise<Awaited<ReturnType<Search['find']>>> => search?.find(words, ignoresCase);

addEventListener('beforeunload', (event) => {
  if (desk.unsaved.size > 0) event.preventDefault();
});
