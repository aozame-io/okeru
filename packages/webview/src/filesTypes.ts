/** What the functions of `@okeru/webview/files` take and give. */

export type Entry = {
  /** Where it is, with the path that was asked for before it. */
  readonly path: string;
  readonly name: string;
  /** `other`: a device, or a link that leads to nothing or to where the app may not go. */
  readonly kind: 'file' | 'folder' | 'other';
  /** In bytes. A folder has 0. */
  readonly size: number;
  /** When it was last written, as `Date.now()` counts. */
  readonly modified: number;
  /** It is a link. `kind`, `size` and `modified` are those of what it leads to. */
  readonly isLink: boolean;
  /** The system did not let the app look into this folder, so what is in it is missing from the list. */
  readonly isUnread?: boolean;
};
export type ListOptions = {
  /** Also what is in the folders in it, and in those. Links to folders are listed, and not gone into. */
  deep?: boolean;
  /** The names of files and folders to leave out, such as `node_modules`, with all that is in them. */
  skip?: readonly string[];
};
export type WatchOptions = Pick<ListOptions, 'skip'>;
export type Change = {
  readonly path: string;
  /** A new name is two changes: `gone` for the old one, and `made` for the new one. */
  readonly kind: 'made' | 'changed' | 'gone';
};
export type Changes = {
  readonly changes: readonly Change[];
  /** There was too much at once to tell each. Read the folder again. */
  readonly isLost: boolean;
};
export type RangeOptions = {
  /** Where to begin, in bytes. */
  from?: number;
  /** How many bytes. At the end of the file there are fewer. */
  length?: number;
};
export type Data = string | BufferSource | Blob;
export type WriteOptions = {
  /** Adds to the end of the file instead of taking its place. */
  append?: boolean;
  /** What `infoOf()` or the last `writeFile()` gave. When another app has written the file since, it stays as it is, and this fails with a `VersionError`. */
  unlessChangedSince?: number;
};
export type MoveOptions = {
  /** Takes the place of a file that is there. A folder is never replaced. */
  replace?: boolean;
};
export type Choice = {
  /** More than one file. */
  several?: boolean;
  /** As for `showOpenFilePicker()`: `[{ description: 'Text', accept: { 'text/plain': ['.txt'] } }]`. */
  types?: readonly { description?: string; accept?: Record<string, string | readonly string[]> }[];
  /** The app may use it also when it is opened the next time. */
  remember?: boolean;
};
/** `data` is a folder of the app alone, and `temp` one that the system empties. */
export type Place =
  | 'data'
  | 'desktop'
  | 'documents'
  | 'downloads'
  | 'home'
  | 'music'
  | 'pictures'
  | 'temp'
  | 'videos';
