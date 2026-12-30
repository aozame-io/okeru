/** Files and folders by where they are: the functions of `@okeru/webview/files` (`../files.ts`) come here through `okeruWindow`. */
import type {
  Changes,
  Choice,
  Data,
  Entry,
  ListOptions,
  MoveOptions,
  Place,
  RangeOptions,
  WatchOptions,
  WriteOptions,
} from '../filesTypes';
import { ask, system } from './ask';
import { bytesOf, eachOf, writePieces } from './draft';
import { chosen, GivenFile, kindsOf } from './files';
import { GivenFolder } from './folder';
import { givenIn, pathIn, textsIn } from './given';
import { aboutIn, changesOf, piecesIn, placeIn, rowsIn, wholeNumberIn } from './givenDisk';
import { inParts } from './large';

const SEPARATOR = system === 'windows' ? '\\' : '/';
/** What lies in a folder has its path with what the page has written before it. */
const within = (folder: string, way: string): string =>
  way === '' ? folder : `${folder.replace(/[/\\]+$/u, '')}${SEPARATOR}${way}`;
const nameOf = (path: string): string =>
  path.split(system === 'windows' ? /[/\\]/u : '/').findLast((part) => part !== '') ?? path;

const put = (what: string, given: object = {}): Promise<Response> =>
  ask('disk', JSON.stringify({ [what]: given }));

const watching = new Map<number, (news: unknown) => void>();
/** Changes may come before the page knows the number of what it watches. */
const early = new Map<number, unknown[]>();
let asking = 0;
/** The window says it when something has changed. */
export function okeruDisk(number: number, news: unknown): void {
  const tell = watching.get(number);
  if (tell !== undefined) tell(news);
  else if (asking > 0) early.set(number, [...(early.get(number) ?? []), news]);
  // The page has been loaded again, and nobody waits for it any more
  else void put('unwatch', { number });
}

/** How much of a file comes at once. */
const PIECE = 1024 * 1024;

async function pathsFrom(choice: Choice, isFolder: boolean): Promise<string[]> {
  const { several = false, types = [], remember = false } = choice;
  const given = await chosen({
    saves: false,
    several,
    folder: isFolder,
    name: '',
    kinds: kindsOf(types),
  });
  return Promise.all(
    given.map(async ({ number }) => pathIn(await put('path', { number, remember }))),
  );
}

const readFile = async (
  path: string,
  { from = 0, length }: RangeOptions = {},
): Promise<Uint8Array<ArrayBuffer>> => {
  const { bytes } = await inParts((range) => put('read', { path, ...range }), {
    from,
    length: length ?? null,
  });
  return bytes;
};

const writeAll = async (
  bytes: Uint8Array<ArrayBuffer>,
  how: { path: string; append: boolean; since: number | null },
): Promise<number> =>
  wholeNumberIn(await ask(`diskwrite/${encodeURIComponent(JSON.stringify(how))}`, bytes));

export const disk = {
  async chooseFolder(options: Pick<Choice, 'remember'> = {}): Promise<string | undefined> {
    const [path] = await pathsFrom(options, true);
    return path;
  },
  chooseFiles: (options: Choice = {}): Promise<string[]> => pathsFrom(options, false),
  remembered: async (): Promise<string[]> => textsIn(await put('remembered')),
  async forget(path: string): Promise<void> {
    await put('forget', { path });
  },
  async placeOf(name: Place): Promise<string | undefined> {
    return placeIn(await put('place', { name }));
  },
  async listFolder(path: string, { deep = false, skip = [] }: ListOptions = {}): Promise<Entry[]> {
    const rows = await rowsIn(await put('list', { path, deep, skip }));
    return rows.map(({ way, kind, size, modified, isLink, isUnread }) => {
      const entry = { path: within(path, way), name: nameOf(way), kind, size, modified, isLink };
      return isUnread === true ? Object.assign(entry, { isUnread }) : entry;
    });
  },
  async infoOf(path: string): Promise<Entry | undefined> {
    try {
      const about = await aboutIn(await put('about', { path }));
      return { path, name: nameOf(path), ...about };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return undefined;
      throw error;
    }
  },
  readFile,
  async readText(path: string): Promise<string> {
    return new TextDecoder().decode(await readFile(path));
  },
  readFiles: async (paths: readonly string[]): Promise<(Uint8Array<ArrayBuffer> | undefined)[]> =>
    piecesIn(await put('readAll', { paths })),
  streamFile(path: string): ReadableStream<Uint8Array<ArrayBuffer>> {
    let from = 0;
    return new ReadableStream({
      async pull(into) {
        const piece = await readFile(path, { from, length: PIECE });
        from += piece.byteLength;
        if (piece.byteLength > 0) into.enqueue(piece);
        // A shorter one is not always the last: another app may still be writing
        else into.close();
      },
    });
  },
  async writeFile(
    path: string,
    data: Data | ReadableStream<Data>,
    { append = false, unlessChangedSince: since }: WriteOptions = {},
  ): Promise<number> {
    if (!(data instanceof ReadableStream))
      return writeAll(await bytesOf(data), { path, append, since: since ?? null });
    if (!append) return writePieces(path, data, since ?? null);
    let last: number | undefined;
    const add = (piece: Uint8Array<ArrayBuffer>): Promise<number> =>
      writeAll(piece, { path, append, since: since === undefined ? null : (last ?? since) });
    await eachOf(data, async (piece) => {
      last = await add(piece);
    });
    return last ?? add(new Uint8Array());
  },
  async makeFolder(path: string): Promise<void> {
    await put('makeFolder', { path });
  },
  async move(from: string, to: string, { replace = false }: MoveOptions = {}): Promise<void> {
    await put('move', { from, to, replace });
  },
  async copy(from: string, to: string, { replace = false }: MoveOptions = {}): Promise<void> {
    await put('copy', { from, to, replace });
  },
  async moveToTrash(path: string): Promise<void> {
    await put('throwAway', { path });
  },
  async deleteForever(path: string): Promise<void> {
    await put('delete', { path });
  },
  async showInFolder(path: string): Promise<void> {
    await put('show', { path });
  },
  async watchFolder(
    path: string,
    onChange: (changes: Changes) => void,
    { skip = [] }: WatchOptions = {},
  ): Promise<() => void> {
    asking += 1;
    let number: number;
    try {
      number = await wholeNumberIn(await put('watch', { path, skip }));
    } finally {
      asking -= 1;
    }
    const tell = (news: unknown): void => {
      const { changes, isLost } = changesOf(news);
      onChange({
        isLost,
        changes: changes.map(({ way, kind }) => ({ path: within(path, way), kind })),
      });
    };
    watching.set(number, tell);
    const before = early.get(number) ?? [];
    if (asking === 0) early.clear();
    else early.delete(number);
    before.forEach((news) => tell(news));
    return () => {
      if (watching.delete(number)) void put('unwatch', { number });
    };
  },
  openFile: async (path: string): Promise<FileSystemFileHandle> =>
    asFile(new GivenFile(await givenIn(await put('handle', { path, isFolder: false })))),
  openFolder: async (path: string): Promise<FileSystemDirectoryHandle> =>
    asFolder(new GivenFolder(await givenIn(await put('handle', { path, isFolder: true })))),
  async pathOf(handle: FileSystemHandle, { remember = false } = {}): Promise<string | undefined> {
    const given: unknown = handle;
    if (!(given instanceof GivenFile || given instanceof GivenFolder)) return undefined;
    return pathIn(await put('path', { number: given.number, remember }));
  },
};
/** They have what the web says that these have, as far as a web view can. */
const asFile = (given: GivenFile): FileSystemFileHandle => given;
const asFolder = (given: GivenFolder): FileSystemDirectoryHandle => given;
