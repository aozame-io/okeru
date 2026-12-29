/** 何を開いていて、どう並べているか。画面は、ここを見て描く */
import { Document } from './documents';
import {
  type Changed,
  chooseFolder,
  type Entry,
  type Folder,
  lastFolder,
  onLaunched,
} from './folder';
import { dropDraft, keepDraft, keepLayout, keptDrafts, keptLayout } from './kept';
import { Search } from './search/search';
import { Shell } from './terminal';

/** エディターの 1 つの欄。分けると 2 つになる */
export type Group = { id: number; tabs: readonly string[]; shown: string | undefined };
export type Place = { path: string; line: number; column: number; length: number };
export type Desk = {
  folder: Folder | undefined;
  /** 中を見たフォルダー。`''` が一番上 */
  listed: ReadonlyMap<string, readonly Entry[]>;
  expanded: readonly string[];
  files: readonly string[];
  /** 検索に読ませた数 */
  read: number;
  open: ReadonlyMap<string, Document>;
  unsaved: ReadonlySet<string>;
  groups: readonly Group[];
  focused: number;
  /** 開いたら、ここへ行く */
  goTo: Place | undefined;
  problem: string | undefined;
  shell: Shell | undefined;
  /** 隠しても、シェルは動いている */
  showsShell: boolean;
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
  shell: undefined,
  showsShell: false,
};

let desk = EMPTY;
let search: Search | undefined;
let isOpening = false;
/** 置ききれなかった書きかけ。閉じると無くなる */
const unkept = new Set<string>();
let unwatch: () => void = () => {};
const listeners = new Set<() => void>();
export const get = (): Desk => desk;
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function change(what: Partial<Desk>): void {
  desk = { ...desk, ...what };
  listeners.forEach((listener) => listener());
  const { folder, groups, focused, expanded } = desk;
  const isLayout = 'groups' in what || 'focused' in what || 'expanded' in what;
  // 開いている途中では、まだ前の並びを消さない
  if (isLayout && !isOpening && folder?.place !== undefined)
    keepLayout(folder.place, { groups, focused, expanded });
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

/** 書きかけを残せていれば、閉じても無くならないので聞かない */
const isLosing = (): boolean =>
  desk.unsaved.size > 0 && (desk.folder?.place === undefined || unkept.size > 0);
const isFine = (): boolean =>
  !isLosing() || confirm(`${desk.unsaved.size} つのファイルが未保存です。保存しないで閉じますか？`);
function keepText(document: Document): void {
  const place = desk.folder?.place;
  if (place === undefined) return;
  const { path, isSaved, draft } = document;
  if (isSaved) dropDraft(place, path);
  if (isSaved || keepDraft(place, path, draft)) unkept.delete(path);
  else unkept.add(path);
}
const keepAll = (): void => desk.open.forEach(keepText);

const show = (from: () => Promise<Folder | undefined>): Promise<void> =>
  trying('フォルダーを開けませんでした', async () => {
    const folder = await from();
    if (folder === undefined || !isFine()) return;
    const top = await folder.list('');
    keepAll();
    search?.end();
    unwatch();
    unwatch = () => {};
    unkept.clear();
    const own = new Search();
    search = own;
    isOpening = true;
    const { shell, showsShell } = desk;
    change({ ...EMPTY, folder, listed: new Map([['', top]]), shell, showsShell });
    try {
      await restore(folder);
    } finally {
      isOpening = false;
    }
    // 読んでいる間の変化も、あとで合わせる
    let line = Promise.resolve();
    await trying('ほかのアプリの変更に気づけません', async () => {
      const end = await folder.watch((changed) => {
        const before = line;
        line = trying('ほかのアプリの変更に合わせられませんでした', async () => {
          await before;
          if (search === own) await follow(own, folder, changed);
        });
      });
      if (search === own) unwatch = end;
      else end();
    });
    line = trying('ファイルを読めませんでした', async () => {
      const files = await folder.files();
      if (search !== own) return;
      change({ files });
      await own.read(folder, files, (read) => {
        if (search === own) change({ read });
      });
      // 書きかけは、ファイルの中身より後に
      if (search === own) desk.unsaved.forEach((path) => putText(desk.open.get(path)!));
    });
    await line;
  });

/** 前に開いていたタブと、書きかけ */
async function restore(folder: Folder): Promise<void> {
  if (folder.place === undefined) return;
  const drafts = keptDrafts(folder.place);
  const layout = keptLayout(folder.place);
  const groups = layout?.groups ?? [];
  const tabs = new Set(groups.flatMap((one) => one.tabs));
  const loose = [...drafts.keys()].filter((path) => !tabs.has(path));
  const lost: string[] = [];
  const opened = await Promise.all(
    [...tabs, ...loose].map(async (path) => {
      try {
        const handle = await folder.file(path);
        return [[path, await Document.open(path, handle, drafts.get(path))] as const];
      } catch {
        // 無くなったファイルのタブは、黙って閉じる。書きかけがあるときだけ知らせる
        if (drafts.has(path)) lost.push(path);
        return [];
      }
    }),
  );
  const listed = await Promise.all(
    (layout?.expanded ?? []).map(async (path) => {
      try {
        return [[path, await folder.list(path)] as const];
      } catch {
        return [];
      }
    }),
  );
  if (desk.folder !== folder) return;
  const open = new Map(opened.flat());
  open.forEach(hear);
  const left = groups
    .map(({ id, tabs: all, shown: at }) => {
      const kept = all.filter((path) => open.has(path));
      return { id, tabs: kept, shown: at !== undefined && kept.includes(at) ? at : kept[0] };
    })
    .filter((one) => one.tabs.length > 0);
  const [first = EMPTY.groups[0]!, ...others] = left;
  const found = loose.filter((path) => open.has(path));
  const start = { ...first, tabs: [...first.tabs, ...found], shown: first.shown ?? found[0] };
  const all = [start, ...others];
  change({
    open,
    unsaved: new Set([...open.values()].filter((one) => !one.isSaved).map(({ path }) => path)),
    groups: all,
    focused: all.some(({ id }) => id === layout?.focused) ? layout!.focused : start.id,
    expanded: listed.flat().map(([path]) => path),
    listed: new Map([...desk.listed, ...listed.flat()]),
    problem:
      lost.length === 0
        ? undefined
        : `${lost.join('、')} は書きかけでしたが、ファイルが無くなったので開けません`,
  });
}

/** ほかのアプリの変更に合わせる */
async function follow(own: Search, folder: Folder, changed: Changed): Promise<void> {
  const { made, written, gone, isLost } = changed;
  if (isLost || made.length > 0 || gone.length > 0) {
    const listed = await Promise.all(
      [...desk.listed.keys()].map(async (path) => {
        try {
          return [[path, await folder.list(path)] as const];
        } catch {
          return [];
        }
      }),
    );
    const files = await folder.files();
    if (search !== own) return;
    const before = desk.files;
    change({ files, read: files.length, listed: new Map(listed.flat()) });
    const now = new Set(files);
    before.filter((path) => !now.has(path)).forEach((path) => own.forget(path));
  }
  // フォルダーごと来たときは、フォルダーの道だけが届く
  const isIn = (path: string): boolean =>
    isLost ||
    written.includes(path) ||
    made.some((one) => path === one || path.startsWith(`${one}/`));
  await Promise.allSettled(
    [...desk.open.values()].filter(({ path }) => isIn(path)).map((one) => one.follow()),
  );
  await own.read(
    folder,
    desk.files.filter((path) => isIn(path) && !desk.unsaved.has(path)),
  );
}

export const openFolder = (): Promise<void> => show(chooseFolder);
let isLaunched = false;
onLaunched((folder) => {
  isLaunched = true;
  void show(() => folder);
});
// 何も渡されずに開いたら、前の続きから
void show(async () => {
  const last = await lastFolder();
  return isLaunched ? undefined : last;
});

export const expand = (expanded: string[], path: string): Promise<void> =>
  trying('フォルダーの中を見られませんでした', async () => {
    change({ expanded });
    const { folder } = desk;
    if (folder === undefined || !expanded.includes(path) || desk.listed.has(path)) return;
    const inside = await folder.list(path);
    change({ listed: new Map([...desk.listed, [path, inside]]) });
  });

const putText = (document: Document): void =>
  search?.put(document.path, new TextEncoder().encode(document.text));
function hear(opened: Document): void {
  const { path } = opened;
  let later: ReturnType<typeof setTimeout> | undefined;
  opened.onChange = () => {
    if (opened.isSaved === desk.unsaved.has(path)) {
      const others = [...desk.unsaved].filter((one) => one !== path);
      change({ unsaved: new Set(opened.isSaved ? others : [...others, path]) });
    }
    clearTimeout(later);
    later = setTimeout(() => {
      if (desk.open.get(path) !== opened) return;
      keepText(opened);
      // 書きかけの中身も、検索に出るように
      putText(opened);
    }, 300);
  };
}
async function document(path: string): Promise<void> {
  const { folder } = desk;
  if (folder === undefined || desk.open.has(path)) return;
  const opened = await Document.open(path, await folder.file(path));
  if (desk.folder !== folder || desk.open.has(path)) return;
  hear(opened);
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
    if (desk.folder?.place !== undefined) dropDraft(desk.folder.place, path);
    unkept.delete(path);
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
    if (desk.files.includes(path)) return openFile(path);
    await folder.file(path, true);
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
export function toggleTerminal(): void {
  if (desk.shell !== undefined) return change({ showsShell: !desk.showsShell });
  const shell = new Shell();
  change({ shell, showsShell: true });
  void trying('ターミナルを開けませんでした', async () => {
    try {
      // 画面に出て、大きさが決まってから
      await new Promise(requestAnimationFrame);
      await shell.run(desk.folder?.place);
    } finally {
      shell.end();
      change({ shell: undefined, showsShell: false });
    }
  });
}
export const find = async (
  words: string,
  ignoresCase: boolean,
): Promise<Awaited<ReturnType<Search['find']>>> => search?.find(words, ignoresCase);

addEventListener('beforeunload', (event) => {
  keepAll();
  if (isLosing()) event.preventDefault();
});
