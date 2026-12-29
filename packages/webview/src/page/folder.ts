/** The folders that the person gave to the page, as `FileSystemDirectoryHandle` has them. The web view of Windows has them itself. */
import { ask } from './ask';
import { chosen, GivenFile } from './files';
import { allGivenIn, type FileNumber, type Given, givenIn, wayIn } from './given';

export type Entry = GivenFile | GivenFolder;
type Made = { create?: boolean };

export class GivenFolder {
  readonly kind = 'directory';
  readonly name: string;
  readonly number: FileNumber;
  constructor({ name, number }: Given) {
    this.name = name;
    this.number = number;
  }
  async #within(name: string, isFolder: boolean, { create = false }: Made): Promise<Given> {
    const asked = JSON.stringify({ name, isFolder, create });
    return givenIn(await ask(`within/${String(this.number)}`, asked));
  }
  async getFileHandle(name: string, options: Made = {}): Promise<GivenFile> {
    return new GivenFile(await this.#within(name, false, options));
  }
  async getDirectoryHandle(name: string, options: Made = {}): Promise<GivenFolder> {
    return new GivenFolder(await this.#within(name, true, options));
  }
  async removeEntry(name: string, { recursive = false } = {}): Promise<void> {
    await ask(`remove/${String(this.number)}`, JSON.stringify({ name, recursive }));
  }
  /** The names on the way to what lies in the folder. */
  async resolve(other: Entry): Promise<string[] | null> {
    return wayIn(await ask(`way/${String(this.number)}`, String(other.number)));
  }
  async *values(): AsyncGenerator<Entry> {
    const all = await allGivenIn(await ask(`list/${String(this.number)}`));
    yield* all.map(entryOf);
  }
  async *keys(): AsyncGenerator<string> {
    // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ渡す決まりの物を、1 つずつ渡し直す
    for await (const { name } of this.values()) yield name;
  }
  async *entries(): AsyncGenerator<[string, Entry]> {
    // oxlint-disable-next-line no-restricted-syntax -- 同上
    for await (const one of this.values()) yield [one.name, one];
  }
  [Symbol.asyncIterator](): AsyncGenerator<[string, Entry]> {
    return this.entries();
  }
  isSameEntry(other: unknown): Promise<boolean> {
    return Promise.resolve(other instanceof GivenFolder && other.number === this.number);
  }
  /** Whoever chose the folder has said yes. */
  queryPermission(): Promise<PermissionState> {
    return Promise.resolve('granted');
  }
  requestPermission(): Promise<PermissionState> {
    return Promise.resolve('granted');
  }
}

export const entryOf = (given: Given): Entry =>
  given.isFolder === true ? new GivenFolder(given) : new GivenFile(given);

export async function showDirectoryPicker(): Promise<GivenFolder> {
  const [folder] = await chosen({
    saves: false,
    several: false,
    folder: true,
    name: '',
    kinds: [],
  });
  if (folder === undefined) throw new DOMException('no folder was chosen', 'AbortError');
  return new GivenFolder(folder);
}
