/** フォルダー全体の検索。ファイルを Worker に分けて持たせ、WASM（`search/`）で同時に探す */
import type { Folder } from '../folder';
import type { Answer, Hit, Question } from './worker';

export type { Hit };
/** 1 つの Worker が見つける数の上限 */
const MOST = 500;
/** これより大きいファイルは探さない */
const LARGEST = 5_000_000;
const HANDS = Math.min(4, Math.max(1, navigator.hardwareConcurrency - 1));
/** まとめて読むファイルの数 */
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
  /** もう探さない */
  forget(path: string): void {
    if (this.#numbers.has(path)) this.put(path, new Uint8Array());
  }
  /** 全部を読ませる。`onRead` は、読んだ数 */
  async read(
    folder: Folder,
    paths: readonly string[],
    onRead: (count: number) => void = () => {},
  ): Promise<void> {
    let next = 0;
    let count = 0;
    const hand = async (): Promise<void> => {
      const some = paths.slice(next, next + AT_ONCE);
      next += AT_ONCE;
      if (some.length === 0) return;
      const all = await folder.read(some);
      all.forEach((bytes, at) => {
        // 読めないファイルは、検索に出ないだけ
        if (bytes === undefined || bytes.length > LARGEST) this.forget(some[at]!);
        else this.put(some[at]!, bytes);
      });
      count += some.length;
      onRead(count);
      return hand();
    };
    await Promise.all([hand(), hand()]);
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
