/**
 * 開いているフォルダー。名前は、フォルダーからの道（`src/main.ts`）で呼ぶ。
 * 使うのは Web 標準の FileSystemDirectoryHandle だけなので、Chrome と Edge でも同じに動く。
 */
export type Entry = { path: string; name: string } & (
  | { kind: 'file'; handle: FileSystemFileHandle }
  | { kind: 'directory'; handle: FileSystemDirectoryHandle }
);

/** 開くまで中を見ず、検索にも入れないフォルダー */
const SKIPPED = new Set(['.git', 'node_modules', 'target', 'dist', '.next', '.venv']);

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
  readonly #root: FileSystemDirectoryHandle;
  constructor(root: FileSystemDirectoryHandle) {
    this.name = root.name;
    this.#root = root;
  }
  async #directory(path: string): Promise<FileSystemDirectoryHandle> {
    const names = path === '' ? [] : path.split('/');
    return names.reduce(
      async (at, name) => (await at).getDirectoryHandle(name),
      Promise.resolve(this.#root),
    );
  }
  /** すぐ下にある物。フォルダーが先 */
  async list(path: string): Promise<Entry[]> {
    const directory = await this.#directory(path);
    return this.#in(directory, path);
  }
  async #in(directory: FileSystemDirectoryHandle, path: string): Promise<Entry[]> {
    const handles = await Array.fromAsync(directory.values());
    const entries = handles.map(
      (handle) =>
        ({
          path: path === '' ? handle.name : `${path}/${handle.name}`,
          name: handle.name,
          kind: handle.kind,
          handle,
        }) as Entry,
    );
    return entries.sort(inOrder);
  }
  /** 下まで全部のファイル。使われるのは、名前で開くときと検索 */
  async files(): Promise<Extract<Entry, { kind: 'file' }>[]> {
    const inside = async (
      directory: FileSystemDirectoryHandle,
      path: string,
    ): Promise<Extract<Entry, { kind: 'file' }>[]> => {
      const entries = await this.#in(directory, path);
      const all = await Promise.all(
        entries.map(async (one) => {
          if (one.kind === 'file') return [one];
          return SKIPPED.has(one.name) ? [] : inside(one.handle, one.path);
        }),
      );
      return all.flat();
    };
    return inside(this.#root, '');
  }
  async create(path: string): Promise<FileSystemFileHandle> {
    const names = path.split('/').filter((name) => name !== '');
    const name = names.pop();
    if (name === undefined) throw new Error('名前がありません');
    const directory = await names.reduce(
      async (at, one) => (await at).getDirectoryHandle(one, { create: true }),
      Promise.resolve(this.#root),
    );
    return directory.getFileHandle(name, { create: true });
  }
}

export const canOpenFolder = window.showDirectoryPicker !== undefined;
/** 選ばなかったときは undefined */
export async function chooseFolder(): Promise<Folder | undefined> {
  try {
    const root = await window.showDirectoryPicker!({ mode: 'readwrite' });
    return new Folder(root);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return undefined;
    throw error;
  }
}

/** `editor ./my-folder` のように、フォルダーを渡して開いたとき */
export function onLaunched(open: (folder: Folder) => void): void {
  window.launchQueue?.setConsumer(({ files }) => {
    const folder = files.find((one) => one.kind === 'directory');
    if (folder !== undefined) open(new Folder(folder as FileSystemDirectoryHandle));
  });
}
