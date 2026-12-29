/** フォルダー全体の検索。ファイルを Worker に分けて持たせ、WASM（`search/`）で同時に探す */
import type { Answer, Hit, Question } from './worker';

export type { Hit };
/** 1 つの Worker が見つける数の上限 */
const MOST = 500;
/** これより大きいファイルは探さない */
const LARGEST = 5_000_000;
const HANDS = Math.min(4, Math.max(1, navigator.hardwareConcurrency - 1));
/** 一度に読むファイルの数 */
const AT_ONCE = 64;

export class Search {
  readonly #workers = Array.from(
    { length: HANDS },
    () => new Worker(new URL('worker.ts', import.meta.url), { type: 'module' }),
  );
  readonly #numbers = new Map<string, number>();
  #question = 0;

  /** どの Worker に持たせるかは、番号で決まる */
  #ask(file: number, question: Question, moved: Transferable[] = []): void {
    this.#workers[file % HANDS]!.postMessage(question, moved);
  }
  put(path: string, bytes: Uint8Array<ArrayBuffer>): void {
    const file = this.#numbers.get(path) ?? this.#numbers.size;
    this.#numbers.set(path, file);
    this.#ask(file, { put: Math.floor(file / HANDS), path, bytes }, [bytes.buffer]);
  }
  /** 全部を読ませる。`onRead` は、読んだ数 */
  async read(
    files: readonly { path: string; handle: FileSystemFileHandle }[],
    onRead: (count: number) => void,
  ): Promise<void> {
    let next = 0;
    let count = 0;
    const hand = async (): Promise<void> => {
      const file = files[next];
      next += 1;
      if (file === undefined) return;
      try {
        const got = await file.handle.getFile();
        if (got.size <= LARGEST) this.put(file.path, new Uint8Array(await got.arrayBuffer()));
      } catch {
        // 読めないファイルは、検索に出ないだけ
      }
      count += 1;
      if (count % 200 === 0 || count === files.length) onRead(count);
      return hand();
    };
    await Promise.all(Array.from({ length: AT_ONCE }, hand));
  }
  /** 新しく探し始めたら、前の答えは undefined になる */
  async find(words: string, ignoresCase: boolean): Promise<Hit[] | undefined> {
    this.#question += 1;
    const question = this.#question;
    const all = await Promise.all(
      this.#workers.map(
        (worker) =>
          new Promise<Hit[]>((done) => {
            const hear = ({ data }: MessageEvent<Answer>): void => {
              if (data.question !== question) return;
              worker.removeEventListener('message', hear);
              done(data.hits);
            };
            worker.addEventListener('message', hear);
            const asked: Question = { question, words, ignoresCase, most: MOST };
            worker.postMessage(asked);
          }),
      ),
    );
    if (question !== this.#question) return undefined;
    return all
      .flat()
      .sort((one, other) => one.path.localeCompare(other.path) || one.line - other.line);
  }
  end(): void {
    this.#workers.forEach((worker) => worker.terminate());
  }
}
