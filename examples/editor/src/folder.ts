/**
 * 開いているフォルダー。名前は、フォルダーからの道（`src/main.ts`）で呼ぶ。
 * アプリの窓では `@okeru/webview/files` を使い、一覧とまとめ読みが速く、変化にも気づく。
 * ブラウザ（Chrome と Edge）では、Web 標準の FileSystemDirectoryHandle だけで動く。
 */
import {
  listFolder,
  infoOf,
  openFolder,
  pathOf,
  readFiles,
  remembered,
  watchFolder,
} from '@okeru/webview/files';
import { isInWindow } from '@okeru/webview/page';

export type Entry = { path: string; name: string; kind: 'file' | 'directory' };
/** `paths` に無い所も変わったかもしれないときは、`isLost` */
export type Changed = {
  made: readonly string[];
  written: readonly string[];
  gone: readonly string[];
  isLost: boolean;
};

/** 開くまで中を見ず、検索にも入れず、変化も見ないフォルダー */
const SKIPPED = ['.git', 'node_modules', 'target', 'dist', '.next', '.venv'];

declare global {
  interface Window {
    launchQueue?: {
      setConsumer: (hear: (launch: { files: readonly FileSystemHandle[] }) => void) => void;
    };
    showDirectoryPicker?: (options?: {
      mode?: 'read' | 'readwrite';
    }) => Promise<FileSystemDirectoryHandle>;
  }
}

const byName = new Intl.Collator('ja', { numeric: true }).compare;
const inOrder = (one: Entry, other: Entry): number =>
  one.kind === other.kind ? byName(one.name, other.name) : one.kind === 'directory' ? -1 : 1;

export class Folder {
  readonly name: string;
  /** パソコンのどこにあるか。ブラウザでは分からない */
  readonly place: string | undefined;
  readonly #root: FileSystemDirectoryHandle;
  constructor(root: FileSystemDirectoryHandle, place?: string) {
    this.name = root.name;
    this.place = place;
    this.#root = root;
  }
  static async of(root: FileSystemDirectoryHandle): Promise<Folder> {
    // 次に開いたときも使えるように、覚えてもらう
    const place = isInWindow() ? await pathOf(root, { remember: true }) : undefined;
    return new Folder(root, place);
  }
  /** OS の区切り。名前に `\` を使える OS もあるので、場所の形で決める */
  get #between(): string {
    return this.place?.startsWith('/') === false ? '\\' : '/';
  }
  #placeOf(path: string): string {
    const [place = '', between] = [this.place, this.#between];
    if (path === '') return place;
    const start = place.endsWith(between) ? place : `${place}${between}`;
    return `${start}${path.replaceAll('/', between)}`;
  }
  #pathOf(place: string): string {
    return place.slice(this.#placeOf('-').length - 1).replaceAll(this.#between, '/');
  }
  async #directory(names: readonly string[], create = false): Promise<FileSystemDirectoryHandle> {
    return names.reduce(
      async (at, name) => (await at).getDirectoryHandle(name, { create }),
      Promise.resolve(this.#root),
    );
  }
  async file(path: string, create = false): Promise<FileSystemFileHandle> {
    const names = path.split('/').filter((name) => name !== '');
    const name = names.pop();
    if (name === undefined) throw new Error('名前がありません');
    return (await this.#directory(names, create)).getFileHandle(name, { create });
  }
  /** すぐ下にある物。フォルダーが先 */
  async list(path: string): Promise<Entry[]> {
    if (this.place !== undefined) return this.#listed(await listFolder(this.#placeOf(path)));
    return this.#in(await this.#directory(path === '' ? [] : path.split('/')), path);
  }
  #listed(all: Awaited<ReturnType<typeof listFolder>>): Entry[] {
    return all
      .filter(({ kind }) => kind !== 'other')
      .map(({ path, name, kind }) => ({
        path: this.#pathOf(path),
        name,
        kind: kind === 'file' ? ('file' as const) : ('directory' as const),
      }))
      .toSorted(inOrder);
  }
  async #in(directory: FileSystemDirectoryHandle, path: string): Promise<Entry[]> {
    const handles = await Array.fromAsync(directory.values());
    return handles
      .map(({ name, kind }) => ({ path: path === '' ? name : `${path}/${name}`, name, kind }))
      .toSorted(inOrder);
  }
  /** 下まで全部のファイル。使われるのは、名前で開くときと検索 */
  async files(): Promise<string[]> {
    if (this.place !== undefined) {
      const all = await listFolder(this.place, { deep: true, skip: SKIPPED });
      return this.#listed(all)
        .filter(({ kind }) => kind === 'file')
        .map(({ path }) => path)
        .toSorted(byName);
    }
    const inside = async (path: string): Promise<string[]> => {
      const all = await Promise.all(
        (await this.list(path)).map(async (one) => {
          if (one.kind === 'file') return [one.path];
          return SKIPPED.includes(one.name) ? [] : inside(one.path);
        }),
      );
      return all.flat();
    };
    return inside('');
  }
  /** まとめて読む。読めないものは undefined */
  read(paths: readonly string[]): Promise<(Uint8Array<ArrayBuffer> | undefined)[]> {
    if (this.place !== undefined) return readFiles(paths.map((path) => this.#placeOf(path)));
    return Promise.all(
      paths.map(async (path) => {
        try {
          const file = await (await this.file(path)).getFile();
          return new Uint8Array(await file.arrayBuffer());
        } catch {
          return undefined;
        }
      }),
    );
  }
  /** ほかのアプリの変更に気づく。ブラウザでは気づけない。やめる関数を返す */
  async watch(hear: (changed: Changed) => void): Promise<() => void> {
    if (this.place === undefined) return () => {};
    return watchFolder(
      this.place,
      ({ changes, isLost }) => {
        const of = (wanted: string): string[] =>
          changes.filter(({ kind }) => kind === wanted).map(({ path }) => this.#pathOf(path));
        hear({ made: of('made'), written: of('changed'), gone: of('gone'), isLost });
      },
      { skip: SKIPPED },
    );
  }
}

/** ブラウザではなく、アプリの窓の中 */
export const isInApp = isInWindow();
export const canOpenFolder = window.showDirectoryPicker !== undefined;
/** 選ばなかったときは undefined */
export async function chooseFolder(): Promise<Folder | undefined> {
  try {
    return await Folder.of(await window.showDirectoryPicker!({ mode: 'readwrite' }));
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return undefined;
    throw error;
  }
}
/** 一度開いたことのあるフォルダーを、場所で開く */
export const folderAt = async (place: string): Promise<Folder> =>
  new Folder(await openFolder(place), place);
/** 前に開いていたフォルダー。無くなっていたら undefined */
export async function lastFolder(): Promise<Folder | undefined> {
  const [last] = isInWindow() ? await remembered() : [];
  if (last === undefined || (await infoOf(last)) === undefined) return undefined;
  return folderAt(last);
}

/** `editor ./my-folder` のように、フォルダーを渡して開いたとき */
export function onLaunched(open: (folder: Promise<Folder>) => void): void {
  window.launchQueue?.setConsumer(({ files }) => {
    const folder = files.find((one) => one.kind === 'directory');
    if (folder !== undefined) open(Folder.of(folder as FileSystemDirectoryHandle));
  });
}
