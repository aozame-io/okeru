/** The files that the person gave to the page, as `FileSystemFileHandle` has them. */
import { ask } from './ask';
import { allGivenIn, type FileNumber, type Given } from './given';
import { inParts } from './large';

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

/** As memory, when it is not a Blob. Of its own, for whoever wrote it may use theirs again. */
const bytesOf = (part: BufferSource | string): Uint8Array<ArrayBuffer> => {
  if (typeof part === 'string') return new TextEncoder().encode(part);
  const theirs = ArrayBuffer.isView(part)
    ? new Uint8Array(part.buffer, part.byteOffset, part.byteLength)
    : new Uint8Array(part);
  return new Uint8Array(theirs);
};
type Piece = Blob | Uint8Array<ArrayBuffer>;
const sizeOf = (piece: Piece): number => (piece instanceof Blob ? piece.size : piece.byteLength);

/** What is written, until it is closed. Then all of it is written at once, so that a file is never left half-written. */
class Draft {
  /**
   * Pieces, and not one: a file that is written from its beginning to its end is put together only once. What came as memory stays
   * memory: the web view keeps a Blob in another program, and a large file would go there and come back.
   */
  #parts: Piece[];
  #size: number;
  #at = 0;
  constructor(before?: Blob) {
    this.#parts = before === undefined ? [] : [before];
    this.#size = before?.size ?? 0;
  }
  get all(): Blob {
    const [only, ...more] = this.#parts;
    const all = only instanceof Blob && more.length === 0 ? only : new Blob(this.#parts);
    this.#parts = [all];
    return all;
  }
  async bytes(): Promise<Uint8Array<ArrayBuffer>> {
    const pieces = this.#parts.filter((piece) => piece instanceof Uint8Array);
    if (pieces.length < this.#parts.length) return new Uint8Array(await this.all.arrayBuffer());
    const [only, ...more] = pieces;
    if (only !== undefined && more.length === 0) return only;
    const all = new Uint8Array(this.#size);
    let at = 0;
    pieces.forEach((piece) => {
      all.set(piece, at);
      at += piece.byteLength;
    });
    return all;
  }
  put(data: Part, at = this.#at): void {
    const part = data instanceof Blob ? data : bytesOf(data);
    const end = at + sizeOf(part);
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
    if (size > this.#size) this.#parts.push(new Uint8Array(size - this.#size));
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
  constructor(draft: Draft, save: (all: Uint8Array<ArrayBuffer>) => Promise<unknown>) {
    super({
      write: (part) => draft.do(part),
      close: async () => void (await save(await draft.bytes())),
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

/**
 * The web view keeps a File in another program. Whoever asks for all of it, and most do so once, gets what has just come instead of
 * having it brought from there. It is given away and not kept, so that a large file does not stay in memory twice.
 */
class ReadFile extends File {
  #bytes: ArrayBuffer | undefined;
  constructor(bytes: ArrayBuffer, name: string, options: FilePropertyBag) {
    super([bytes], name, options);
    this.#bytes = bytes;
  }
  #given(): ArrayBuffer | undefined {
    const bytes = this.#bytes;
    this.#bytes = undefined;
    return bytes;
  }
  override arrayBuffer(): Promise<ArrayBuffer> {
    const bytes = this.#given();
    return bytes === undefined ? super.arrayBuffer() : Promise.resolve(bytes);
  }
  override text(): Promise<string> {
    const bytes = this.#given();
    return bytes === undefined ? super.text() : Promise.resolve(new TextDecoder().decode(bytes));
  }
}

/** In the language of the person, for the page may know nothing of it. */
const changedIn = (name: string): string => {
  const texts: Record<string, string> = {
    ja: `「${name}」は、開いたあとにほかの場所で変更されました。上書きすると、その変更は失われます。上書きしますか？`,
    zh: `“${name}”在打开后已在别处被更改。覆盖后，那些更改将会丢失。要覆盖吗？`,
  };
  return (
    texts[navigator.language.slice(0, 2)] ??
    `“${name}” was changed somewhere else after it was opened. If you replace it, those changes are lost. Replace it?`
  );
};
/** Two windows can have the same file open, and other apps too. Nothing that one of them wrote is lost without a word. */
async function saveGiven({ name, number }: GivenFile, all: Uint8Array<ArrayBuffer>): Promise<void> {
  try {
    await ask(`write/${String(number)}`, all);
  } catch (error) {
    const isChanged = error instanceof DOMException && error.name === 'AbortError';
    // oxlint-disable-next-line no-alert -- どのアプリの画面でも、その見た目に頼らずに聞く
    if (!isChanged || !confirm(changedIn(name))) throw error;
    await ask(`overwrite/${String(number)}`, all);
  }
}

export class GivenFile {
  readonly kind = 'file';
  readonly name: string;
  readonly number: FileNumber;
  constructor({ name, number }: Given) {
    this.name = name;
    this.number = number;
  }
  async getFile(): Promise<File> {
    const { bytes, first } = await inParts((range) =>
      ask(`read/${String(this.number)}`, JSON.stringify(range)),
    );
    const lastModified = Number(first.headers.get('x-written'));
    return new ReadFile(bytes.buffer, this.name, { lastModified });
  }
  async createWritable({ keepExistingData = false } = {}): Promise<Writable> {
    const before = keepExistingData ? await this.getFile() : undefined;
    // The web view of a Mac gives the window no body that is a Blob
    return new Writable(new Draft(before), (all) => saveGiven(this, all));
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

export const kindsOf = (types: readonly Kind[]): { name: string; endings: string[] }[] =>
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
  return allGivenIn(await ask('choose', JSON.stringify(asked)));
}
export async function choose(saves: boolean, choice: Choice = {}): Promise<GivenFile[]> {
  const { types = [], multiple = false, suggestedName = '' } = choice;
  const asked = { saves, several: multiple, name: suggestedName, kinds: kindsOf(types) };
  const files = await chosen(asked);
  if (files.length === 0) throw new DOMException('no file was chosen', 'AbortError');
  return files.map((file) => new GivenFile(file));
}
