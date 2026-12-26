/** The files that the person gave to the page, as `FileSystemFileHandle` has them. */
import { ask } from './ask';

export type Given = {
  readonly number: number;
  readonly name: string;
  readonly isFolder?: boolean;
};
type Kind = { description?: string; accept?: Record<string, string | readonly string[]> };
export type Choice = {
  types?: readonly Kind[];
  multiple?: boolean;
  suggestedName?: string;
};
type Part = Blob | BufferSource | string;
type Command = {
  type: 'write' | 'seek' | 'truncate';
  data?: Part | null;
  position?: number | null;
  size?: number | null;
};

const isCommand = (part: Part | Command): part is Command =>
  typeof part === 'object' && 'type' in part && !(part instanceof Blob);
const wrong = (text: string): DOMException => new DOMException(text, 'SyntaxError');

/** What is written, until it is closed. Then all of it is written at once, so that a file is never left half-written. */
class Draft {
  /** Pieces, and not one: a file that is written from its beginning to its end is put together only once. */
  #parts: Blob[];
  #size: number;
  #at = 0;
  constructor(before: Blob) {
    this.#parts = [before];
    this.#size = before.size;
  }
  get all(): Blob {
    const [only, ...more] = this.#parts;
    const all = only !== undefined && more.length === 0 ? only : new Blob(this.#parts);
    this.#parts = [all];
    return all;
  }
  put(data: Part, at = this.#at): void {
    const part = new Blob([data]);
    const end = at + part.size;
    if (at === this.#size) this.#parts.push(part);
    else {
      if (at > this.#size) this.resize(at);
      const { all } = this;
      this.#parts = [all.slice(0, at), part, all.slice(end)];
    }
    this.#size = Math.max(this.#size, end);
    this.#at = end;
  }
  resize(size: number): void {
    if (size > this.#size) this.#parts.push(new Blob([new Uint8Array(size - this.#size)]));
    else this.#parts = [this.all.slice(0, size)];
    this.#size = size;
    this.#at = Math.min(this.#at, size);
  }
  do(part: Part | Command): void {
    if (!isCommand(part)) this.put(part);
    else if (part.type === 'write') {
      if (part.data === undefined || part.data === null) throw wrong('there is no data to write');
      this.put(part.data, part.position ?? undefined);
    } else if (part.type === 'seek') {
      if (typeof part.position !== 'number') throw wrong('there is no position to seek');
      this.#at = part.position;
    } else {
      if (typeof part.size !== 'number') throw wrong('there is no size to truncate to');
      this.resize(part.size);
    }
  }
}

/** As `FileSystemWritableFileStream`: a stream that can be written to by itself, too. */
class Writable extends WritableStream<Part | Command> {
  constructor(draft: Draft, save: (all: Blob) => Promise<unknown>) {
    super({
      write: (part) => draft.do(part),
      close: async () => void (await save(draft.all)),
    });
  }
  async write(part: Part | Command): Promise<void> {
    const writer = this.getWriter();
    try {
      await writer.write(part);
    } finally {
      writer.releaseLock();
    }
  }
  seek(position: number): Promise<void> {
    return this.write({ type: 'seek', position });
  }
  truncate(size: number): Promise<void> {
    return this.write({ type: 'truncate', size });
  }
}

export class GivenFile {
  readonly kind = 'file';
  readonly name: string;
  readonly number: number;
  constructor({ name, number }: Given) {
    this.name = name;
    this.number = number;
  }
  async getFile(): Promise<File> {
    const answer = await ask(`read/${String(this.number)}`);
    const lastModified = Number(answer.headers.get('x-written'));
    return new File([await answer.arrayBuffer()], this.name, { lastModified });
  }
  async createWritable({ keepExistingData = false } = {}): Promise<Writable> {
    const before = keepExistingData ? await this.getFile() : new Blob();
    // The web view of a Mac gives the window no body that is a Blob
    return new Writable(new Draft(before), async (all) =>
      ask(`write/${String(this.number)}`, await all.arrayBuffer()),
    );
  }
  isSameEntry(other: unknown): Promise<boolean> {
    return Promise.resolve(other instanceof GivenFile && other.number === this.number);
  }
  /** Whoever chose the file has said yes. */
  queryPermission(): Promise<PermissionState> {
    return Promise.resolve('granted');
  }
  requestPermission(): Promise<PermissionState> {
    return Promise.resolve('granted');
  }
}

const kindsOf = (types: readonly Kind[]): { name: string; endings: string[] }[] =>
  types.map(({ description = '', accept = {} }) => ({
    name: description,
    endings: Object.values(accept)
      .flat()
      .map((ending) => ending.replace(/^\./u, '')),
  }));

type Asked = {
  saves: boolean;
  several: boolean;
  folder?: boolean;
  name: string;
  kinds: ReturnType<typeof kindsOf>;
};
export async function chosen(asked: Asked): Promise<Given[]> {
  const answer = await ask('choose', JSON.stringify(asked));
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 同じ版の窓が書いた答え
  return (await answer.json()) as Given[];
}
export async function choose(saves: boolean, choice: Choice = {}): Promise<GivenFile[]> {
  const { types = [], multiple = false, suggestedName = '' } = choice;
  const asked = { saves, several: multiple, name: suggestedName, kinds: kindsOf(types) };
  const files = await chosen(asked);
  if (files.length === 0) throw new DOMException('no file was chosen', 'AbortError');
  return files.map((file) => new GivenFile(file));
}
