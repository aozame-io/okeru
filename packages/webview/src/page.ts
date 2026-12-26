/**
 * What the window adds to a page before anything else runs in it: the parts of the web that Chrome and Edge have for installed apps,
 * and that the web views of the systems do not. An app that works as an installed web app needs no line of code for the window.
 *
 * The window puts the word that only this page knows in the place of `PASS`.
 */
type Given = { readonly number: number; readonly name: string };
type Kind = { description?: string; accept?: Record<string, string | readonly string[]> };
type Choice = {
  types?: readonly Kind[];
  multiple?: boolean;
  suggestedName?: string;
};
type Launch = { readonly files: readonly GivenFile[] };

declare const PASS: string;

/** One of the questions that the window knows (`host/src/asked.rs`). */
async function ask(name: string, body?: BodyInit): Promise<Response> {
  const answer = await fetch(`/~okeru/${name}`, {
    method: 'POST',
    headers: { 'x-okeru': PASS },
    body: body ?? '',
  });
  if (answer.ok) return answer;
  const kind = { 403: 'NotAllowedError', 404: 'NotFoundError' }[answer.status];
  throw new DOMException(await answer.text(), kind ?? 'InvalidStateError');
}

/** A file that the person gave to the page, as `FileSystemFileHandle`. */
class GivenFile {
  readonly kind = 'file';
  readonly name: string;
  readonly #number: number;
  constructor({ name, number }: Given) {
    this.name = name;
    this.#number = number;
  }
  async getFile(): Promise<File> {
    const answer = await ask(`read/${String(this.#number)}`);
    const lastModified = Number(answer.headers.get('x-written'));
    return new File([await answer.arrayBuffer()], this.name, { lastModified });
  }
  /** All of it is written at once, when it is closed. */
  createWritable(): Promise<{
    write: (part: BlobPart) => Promise<void>;
    close: () => Promise<void>;
    abort: () => Promise<void>;
  }> {
    let parts: BlobPart[] = [];
    return Promise.resolve({
      write(part) {
        parts.push(part);
        return Promise.resolve();
      },
      // The web view of a Mac gives the window no body that is a Blob
      close: async () =>
        void (await ask(`write/${String(this.#number)}`, await new Blob(parts).arrayBuffer())),
      abort() {
        parts = [];
        return Promise.resolve();
      },
    });
  }
  isSameEntry(other: unknown): Promise<boolean> {
    return Promise.resolve(other instanceof GivenFile && other.#number === this.#number);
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

async function choose(saves: boolean, choice: Choice = {}): Promise<GivenFile[]> {
  const { types = [], multiple = false, suggestedName = '' } = choice;
  const asked = { saves, several: multiple, name: suggestedName, kinds: kindsOf(types) };
  const answer = await ask('choose', JSON.stringify(asked));
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 同じ版の窓が書いた答え
  const files = (await answer.json()) as Given[];
  if (files.length === 0) throw new DOMException('no file was chosen', 'AbortError');
  return files.map((file) => new GivenFile(file));
}

/** A download asks where to: a web view has no list of downloads, and the person would not find it. */
async function download({ href, download: name }: HTMLAnchorElement): Promise<void> {
  const answer = await fetch(href);
  const bytes = await answer.blob();
  try {
    const [file] = await choose(true, { suggestedName: name });
    const into = await file?.createWritable();
    await into?.write(bytes);
    await into?.close();
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
  }
}
const isDownload = (link: HTMLAnchorElement): boolean =>
  link.hasAttribute('download') && /^(?:blob|data):/u.test(link.href);
// oxlint-disable-next-line typescript/unbound-method -- 下で、押されたリンクに付けて呼ぶ
const { click } = HTMLAnchorElement.prototype;
/** Also for a link that is on no page, which tells nobody that it was clicked. */
HTMLAnchorElement.prototype.click = function onClick(this: HTMLAnchorElement): void {
  if (isDownload(this)) void download(this);
  else click.call(this);
};
addEventListener('click', (event) => {
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (event.defaultPrevented || link === null || !isDownload(link)) return;
  event.preventDefault();
  void download(link);
});

const launchQueue = {
  setConsumer(consumer: (launch: Launch) => void): void {
    void (async () => {
      const answer = await ask('launched');
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 同じ版の窓が書いた答え
      const files = (await answer.json()) as Given[];
      consumer({ files: files.map((file) => new GivenFile(file)) });
    })();
  },
};

const added = {
  launchQueue,
  showOpenFilePicker: (choice?: Choice): Promise<GivenFile[]> => choose(false, choice),
  showSaveFilePicker: async (choice?: Choice) => {
    const [file] = await choose(true, choice);
    return file;
  },
  /** The window asks before it closes, as a browser does. */
  okeruMayClose(): void {
    const event = new Event('beforeunload', { cancelable: true });
    const isFree = dispatchEvent(event);
    void ask('closing', JSON.stringify(!isFree));
  },
};
Object.entries(added).forEach(([name, value]) => {
  Object.defineProperty(globalThis, name, { value, configurable: true });
});
// There is nothing to keep for when there is no network: the page is on the computer
Reflect.deleteProperty(Navigator.prototype, 'serviceWorker');
