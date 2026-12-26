/** The folders that the person gave to the page, as `FileSystemDirectoryHandle` has them. The web view of Windows has them itself. */
import { ask } from './ask';
import { chosen, GivenFile, type Given } from './files';

type Entry = GivenFile | GivenFolder;
type Made = { create?: boolean };

export class GivenFolder {
  readonly kind = 'directory';
  readonly name: string;
  readonly number: number;
  constructor({ name, number }: Given) {
    this.name = name;
    this.number = number;
  }
  async #within(name: string, isFolder: boolean, { create = false }: Made): Promise<Given> {
    const asked = JSON.stringify({ name, isFolder, create });
    const answer = await ask(`within/${String(this.number)}`, asked);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 同じ版の窓が書いた答え
    return (await answer.json()) as Given;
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
    const answer = await ask(`way/${String(this.number)}`, String(other.number));
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 同上
    return (await answer.json()) as string[] | null;
  }
  async *values(): AsyncGenerator<Entry> {
    const answer = await ask(`list/${String(this.number)}`);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 同上
    const all = (await answer.json()) as Given[];
    yield* all.map((one) => (one.isFolder === true ? new GivenFolder(one) : new GivenFile(one)));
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
