/**
 * `@okeru/webview/files`: for the page of an app, files and folders by where they are. All of it needs `--allow files`. The app may then use
 * what the person chooses and a folder of its own, and `files` in the settings opens more.
 */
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
} from './filesTypes';
import type { disk } from './page/disk';

export type * from './filesTypes';

function own(): typeof disk {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 窓が置いたもの。型はこのパッケージの中で合わせてある
  const { okeruWindow: window } = globalThis as { okeruWindow?: { disk?: typeof disk } };
  if (window?.disk !== undefined) return window.disk;
  // A browser has none, and to do nothing would look as if a file had been written
  throw new DOMException('only an app of @okeru/webview has these files', 'NotSupportedError');
}
/** What goes wrong comes with the promise, and is not thrown before there is one. */
// oxlint-disable-next-line require-await -- 投げたものも約束に入れるために async にする
const through = async <T>(task: (all: typeof disk) => Promise<T>): Promise<T> => task(own());

/** Asks the person for a folder. The app may use all that is in it from then on. `undefined` when they press Cancel. */
export const chooseFolder = (options?: Pick<Choice, 'remember'>): Promise<string | undefined> =>
  through((all) => all.chooseFolder(options));
/** Asks the person for files. None when they press Cancel. */
export const chooseFiles = (options?: Choice): Promise<string[]> =>
  through((all) => all.chooseFiles(options));
/** What was chosen with `remember`, the last one first. Some may be gone by now. */
export const remembered = (): Promise<string[]> => through((all) => all.remembered());
/** The app may not use it any more. */
export const forget = (path: string): Promise<void> => through((all) => all.forget(path));
/** Where a folder of the system is, or `undefined` where there is none. */
export const placeOf = (name: Place): Promise<string | undefined> =>
  through((all) => all.placeOf(name));

/** What is in a folder, in no order. */
export const listFolder = (path: string, options?: ListOptions): Promise<Entry[]> =>
  through((all) => all.listFolder(path, options));
/** What there is at a path, or `undefined` where there is nothing. */
export const infoOf = (path: string): Promise<Entry | undefined> =>
  through((all) => all.infoOf(path));
/** Tells of what changes in a folder and in all folders in it, a few changes at a time. Gives what ends it. */
export const watchFolder = (
  path: string,
  onChange: (changes: Changes) => void,
  options?: WatchOptions,
): Promise<() => void> => through((all) => all.watchFolder(path, onChange, options));

/** All of a file, or a part of it. */
export const readFile = (path: string, options?: RangeOptions): Promise<Uint8Array<ArrayBuffer>> =>
  through((all) => all.readFile(path, options));
export const readText = (path: string): Promise<string> => through((all) => all.readText(path));
/** Many files with one question, which is faster than one after another. `undefined` for each that cannot be read. */
export const readFiles = (
  paths: readonly string[],
): Promise<(Uint8Array<ArrayBuffer> | undefined)[]> => through((all) => all.readFiles(paths));
/** A large file, piece by piece. */
export const streamFile = (path: string): ReadableStream<Uint8Array<ArrayBuffer>> =>
  own().streamFile(path);
/** Writes a file. A stream is written bit by bit, however long it is. When it goes wrong, the file is as it was. Gives when it was written. */
export const writeFile = (
  path: string,
  data: Data | ReadableStream<Data>,
  options?: WriteOptions,
): Promise<number> => through((all) => all.writeFile(path, data, options));

/** With all folders on the way to it. Nothing happens when it is there. */
export const makeFolder = (path: string): Promise<void> => through((all) => all.makeFolder(path));
/** To another place, or only to another name. `to` is the new path, and not the folder to put it in. */
export const move = (from: string, to: string, options?: MoveOptions): Promise<void> =>
  through((all) => all.move(from, to, options));
/** A folder with all that is in it. */
export const copy = (from: string, to: string, options?: MoveOptions): Promise<void> =>
  through((all) => all.copy(from, to, options));
/** The person can take it back from there. */
export const moveToTrash = (path: string): Promise<void> => through((all) => all.moveToTrash(path));
/** Nobody can take it back. Of a folder, all that is in it. */
export const deleteForever = (path: string): Promise<void> =>
  through((all) => all.deleteForever(path));
/** In the Finder, the Explorer or the file manager. */
export const showInFolder = (path: string): Promise<void> =>
  through((all) => all.showInFolder(path));

/** The file as `showOpenFilePicker()` gives it, for code that takes such a handle. */
export const openFile = (path: string): Promise<FileSystemFileHandle> =>
  through((all) => all.openFile(path));
/** The folder as `showDirectoryPicker()` gives it. */
export const openFolder = (path: string): Promise<FileSystemDirectoryHandle> =>
  through((all) => all.openFolder(path));
/** Where the file or the folder is that the person has chosen or opened the app with. `undefined` for one that is not of the window. */
export const pathOf = (
  handle: FileSystemHandle,
  options?: Pick<Choice, 'remember'>,
): Promise<string | undefined> => through((all) => all.pathOf(handle, options));
